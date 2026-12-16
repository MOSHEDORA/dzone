import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  createEmptySizeStock,
  focusToDefaultCategories,
  getProductSizeStock,
  getSizeAvailableStock,
  inferDefaultVariantMode,
  normalizeCategory,
  PLATFORM_FEE_RATE,
  SCHEMA_LIMITS,
  VALID_CATEGORIES,
  VALID_EMPLOYEE_DEPARTMENTS,
  VALID_EMPLOYEE_STATUSES,
  VALID_FINANCE_ACCOUNTS,
  VALID_FINANCE_CATEGORIES,
  VALID_FINANCE_TYPES,
  VALID_SIZES,
  writeLocalSellerCategories,
  type AccountMode,
  type CartItem,
  type EmployeeDepartment,
  type EmployeeStatus,
  type FinanceAccount,
  type FinanceCategory,
  type FinanceEntryType,
  type GarmentSize,
  type Order,
  type OrderStatus,
  type PaymentMethod,
  type PayoutMethod,
  type Product,
  type ProductCategory,
  type SellerCategoryFocus,
  type SellerPayoutAccount,
  type SellerStore,
  type SettlementCycle,
  type SizeStockMap,
} from '../types';
import { db, handleFirestoreError, isTransientOfflineError, OperationType } from './firebase';
import { generateOrderNumber, generatePayoutRef, generateSafeId } from './format';
import { isFirestoreImageRef } from './imageUpload';

function clampText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function sanitizePositiveNumber(value: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.min(Math.round(num), max);
}

function sanitizeNonNegativeInt(value: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.floor(num), max);
}

export interface SaveUserProfileInput {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  addressLine: string;
  city: string;
  postalCode: string;
  accountMode: AccountMode;
  isNew: boolean;
}

export async function saveUserProfile(input: SaveUserProfileInput): Promise<void> {
  const path = `users/${input.uid}`;
  const displayName = clampText(input.displayName, SCHEMA_LIMITS.MAX_DISPLAY_NAME);
  const email = clampText(input.email, SCHEMA_LIMITS.MAX_EMAIL);
  if (!displayName) {
    throw new Error('Please enter your full name.');
  }
  if (email.length < 3) {
    throw new Error('A valid account email is required.');
  }

  try {
    const ref = doc(db, 'users', input.uid);
    const snap = await getDoc(ref);
    const shouldCreate = !snap.exists();
    const payload = {
      displayName,
      email,
      phone: clampText(input.phone, SCHEMA_LIMITS.MAX_PHONE),
      addressLine: clampText(input.addressLine, SCHEMA_LIMITS.MAX_ADDRESS),
      city: clampText(input.city, SCHEMA_LIMITS.MAX_CITY),
      postalCode: clampText(input.postalCode, SCHEMA_LIMITS.MAX_POSTAL),
      accountMode: input.accountMode,
      updatedAt: serverTimestamp(),
    };

    if (shouldCreate) {
      await setDoc(ref, {
        uid: input.uid,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, input.isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function ensureUserProfileExists(
  user: {
    uid: string;
    displayName: string | null;
    email: string | null;
    providerData?: { email?: string | null; displayName?: string | null }[];
  },
  preferredMode: AccountMode = 'buyer'
): Promise<boolean> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  const attempt = async (): Promise<boolean> => {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return false;
    }

    const fallbackEmail =
      user.email ||
      user.providerData?.find((p) => p?.email)?.email ||
      `member-${user.uid.slice(0, 8)}@dzone.in`;
    const emailPrefix = fallbackEmail.split('@')[0] || 'D-Zone Member';
    const fallbackName =
      user.displayName ||
      user.providerData?.find((p) => p?.displayName)?.displayName ||
      emailPrefix;

    await setDoc(ref, {
      uid: user.uid,
      displayName: clampText(fallbackName, SCHEMA_LIMITS.MAX_DISPLAY_NAME) || 'D-Zone Member',
      email: clampText(fallbackEmail, SCHEMA_LIMITS.MAX_EMAIL),
      phone: '',
      addressLine: '',
      city: '',
      postalCode: '',
      accountMode: preferredMode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  };

  try {
    return await attempt();
  } catch (error) {
    if (isTransientOfflineError(error)) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      try {
        return await attempt();
      } catch (retryError) {
        if (isTransientOfflineError(retryError)) {
          return false;
        }
        handleFirestoreError(retryError, OperationType.CREATE, path);
      }
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function checkSellerStoreExists(sellerId: string): Promise<boolean> {
  const path = `sellers/${sellerId}`;
  try {
    const snap = await getDoc(doc(db, 'sellers', sellerId));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface SaveSellerStoreInput {
  sellerId: string;
  storeName: string;
  tagline: string;
  categoryFocus: SellerCategoryFocus;
  registeredCategories?: ProductCategory[];
  city: string;
  gstVerified: boolean;
  isNew: boolean;
}

function sanitizeRegisteredCategories(
  categories: ProductCategory[] | undefined,
  categoryFocus: SellerCategoryFocus
): ProductCategory[] {
  const seen = new Set<ProductCategory>();
  const out: ProductCategory[] = [];
  const push = (c: ProductCategory) => {
    if ((VALID_CATEGORIES as readonly string[]).includes(c) && !seen.has(c) && out.length < 12) {
      seen.add(c);
      out.push(c);
    }
  };
  if (Array.isArray(categories)) {
    for (const c of categories) push(c);
  }
  for (const c of focusToDefaultCategories(categoryFocus)) {
    push(c);
  }
  return out;
}

export async function saveSellerStore(input: SaveSellerStoreInput): Promise<void> {
  const path = `sellers/${input.sellerId}`;
  const storeName = clampText(input.storeName, SCHEMA_LIMITS.MAX_STORE_NAME);
  const city = clampText(input.city, SCHEMA_LIMITS.MAX_CITY);
  if (storeName.length < 2) {
    throw new Error('Please enter a store name (at least 2 characters).');
  }
  if (city.length < 2) {
    throw new Error('Please enter your store city (at least 2 characters).');
  }

  const sanitizedCats = sanitizeRegisteredCategories(
    input.registeredCategories,
    input.categoryFocus
  );
  if (sanitizedCats.length > 0) {
    writeLocalSellerCategories(input.sellerId, sanitizedCats);
  }

  try {
    const ref = doc(db, 'sellers', input.sellerId);
    const snap = await getDoc(ref);
    const shouldCreate = !snap.exists();

    const basePayload = {
      storeName,
      tagline: clampText(input.tagline, SCHEMA_LIMITS.MAX_TAGLINE),
      categoryFocus: input.categoryFocus,
      city,
      gstVerified: Boolean(input.gstVerified),
      updatedAt: serverTimestamp(),
    };
    const fullPayload =
      sanitizedCats.length > 0
        ? { ...basePayload, registeredCategories: sanitizedCats }
        : basePayload;

    try {
      if (shouldCreate) {
        await setDoc(ref, {
          sellerId: input.sellerId,
          ...fullPayload,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, fullPayload);
      }
    } catch (innerErr) {
      const code = (innerErr as { code?: string })?.code || '';
      if (sanitizedCats.length > 0 && code === 'permission-denied') {
        // Fallback when deployed rules do not yet whitelist registeredCategories
        if (shouldCreate) {
          await setDoc(ref, {
            sellerId: input.sellerId,
            ...basePayload,
            createdAt: serverTimestamp(),
          });
        } else {
          await updateDoc(ref, basePayload);
        }
      } else {
        throw innerErr;
      }
    }
  } catch (error) {
    handleFirestoreError(error, input.isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function registerSellerCategories(
  store: SellerStore,
  nextCategories: ProductCategory[]
): Promise<ProductCategory[]> {
  const clean = Array.from(
    new Set(
      nextCategories.filter((c): c is ProductCategory =>
        (VALID_CATEGORIES as readonly string[]).includes(c)
      )
    )
  ).slice(0, 12);
  if (clean.length === 0) {
    throw new Error('Select at least one product category to register.');
  }
  const nextFocus: SellerCategoryFocus =
    clean.length === 1 ? clean[0] : 'Multi-Category Superstore';

  await saveSellerStore({
    sellerId: store.sellerId,
    storeName: store.storeName,
    tagline: store.tagline,
    categoryFocus: nextFocus,
    registeredCategories: clean,
    city: store.city,
    gstVerified: store.gstVerified,
    isNew: false,
  });
  return clean;
}

export interface SavePayoutAccountInput {
  sellerId: string;
  beneficiaryName: string;
  bankName: string;
  accountLast4: string;
  ifscCode: string;
  upiId: string;
  gstNumber: string;
  settlementCycle: SettlementCycle;
  isNew: boolean;
}

export async function saveSellerPayoutAccount(input: SavePayoutAccountInput): Promise<void> {
  const path = `sellers/${input.sellerId}/payoutProfile/account`;
  const beneficiaryName = clampText(input.beneficiaryName, SCHEMA_LIMITS.MAX_DISPLAY_NAME);
  const bankName = clampText(input.bankName, SCHEMA_LIMITS.MAX_DISPLAY_NAME);
  const digitsOnly = input.accountLast4.replace(/\D/g, '');
  const cleanIfsc = input.ifscCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);

  if (beneficiaryName.length < 2) {
    throw new Error('Please enter the account holder name.');
  }
  if (bankName.length < 2) {
    throw new Error('Please enter your bank name.');
  }
  if (digitsOnly.length !== 4) {
    throw new Error('Please enter the last 4 digits of your bank account number.');
  }
  if (cleanIfsc.length < 4) {
    throw new Error('Please enter a valid IFSC code (at least 4 characters).');
  }

  try {
    const ref = doc(db, 'sellers', input.sellerId, 'payoutProfile', 'account');
    const snap = await getDoc(ref);
    const shouldCreate = !snap.exists();

    const payload = {
      beneficiaryName,
      bankName,
      accountLast4: digitsOnly,
      ifscCode: cleanIfsc,
      upiId: clampText(input.upiId, 80),
      gstNumber: clampText(input.gstNumber.toUpperCase(), 20),
      settlementCycle: input.settlementCycle,
      updatedAt: serverTimestamp(),
    };

    if (shouldCreate) {
      await setDoc(ref, {
        sellerId: input.sellerId,
        ...payload,
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, input.isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export interface ProductFormInput {
  title: string;
  brand: string;
  category: ProductCategory;
  subCategory: string;
  description: string;
  price: number;
  mrp: number;
  sizes: GarmentSize[];
  sizeStock: SizeStockMap;
  color: string;
  fabric: string;
  imageUrls: string[];
  status: 'active' | 'paused';
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function validateProductFields(input: ProductFormInput) {
  const title = clampText(input.title, SCHEMA_LIMITS.MAX_TITLE);
  const brand = clampText(input.brand, SCHEMA_LIMITS.MAX_BRAND);
  const subCategory = clampText(input.subCategory, SCHEMA_LIMITS.MAX_SUBCATEGORY);
  const description = clampText(input.description, SCHEMA_LIMITS.MAX_DESCRIPTION);
  const color = clampText(input.color, SCHEMA_LIMITS.MAX_COLOR);
  const fabric = clampText(input.fabric, SCHEMA_LIMITS.MAX_FABRIC);

  const cleanImageUrls = (input.imageUrls || [])
    .map((u) => clampText(u, SCHEMA_LIMITS.MAX_IMAGE_URL))
    .filter((u) => isFirestoreImageRef(u))
    .slice(0, SCHEMA_LIMITS.MAX_PRODUCT_IMAGES);

  if (codePointLength(title) < 2) throw new Error('Product title must be at least 2 characters.');
  if (codePointLength(brand) < 2) throw new Error('Brand or label must be at least 2 characters.');
  if (codePointLength(subCategory) < 2) {
    throw new Error('Sub-category must be at least 2 characters.');
  }
  if (codePointLength(description) < 10) {
    throw new Error('Description must be at least 10 characters.');
  }
  if (codePointLength(color) < 1) {
    throw new Error('Please enter a colour, finish, or pack variant.');
  }
  if (codePointLength(fabric) < 2) {
    throw new Error('Please enter key specs, material, or shelf-life details.');
  }
  if (cleanImageUrls.length === 0) {
    throw new Error('Please attach at least one real product photo from your device.');
  }

  const category = VALID_CATEGORIES.includes(input.category) ? input.category : 'Apparel & Fashion';
  const price = sanitizePositiveNumber(input.price, SCHEMA_LIMITS.MAX_PRICE);
  const mrp = Math.max(price, sanitizePositiveNumber(input.mrp, SCHEMA_LIMITS.MAX_PRICE));
  const rawValidSizes = Array.from(new Set(input.sizes.filter((s) => VALID_SIZES.includes(s)))).slice(
    0,
    10
  );
  const inferred = inferDefaultVariantMode(category, title, subCategory);
  const validSizes: GarmentSize[] =
    rawValidSizes.length > 0 ? rawValidSizes : [inferred.defaultOption];

  const cleanSizeStock = createEmptySizeStock();
  let totalStock = 0;
  for (const sz of validSizes) {
    const qty = sanitizeNonNegativeInt(input.sizeStock?.[sz] ?? 0, SCHEMA_LIMITS.MAX_STOCK);
    cleanSizeStock[sz] = qty;
    totalStock += qty;
  }

  const status: 'active' | 'paused' = input.status === 'paused' ? 'paused' : 'active';

  return {
    title,
    brand,
    category,
    subCategory,
    description,
    price,
    mrp,
    stock: totalStock,
    sizes: validSizes,
    sizeStock: cleanSizeStock,
    color,
    fabric,
    imageUrl: cleanImageUrls[0],
    imageUrls: cleanImageUrls,
    status,
  };
}

export interface CreateProductResult {
  productId: string;
  restocked: boolean;
  totalStock: number;
}

export async function createProductListing(
  sellerId: string,
  storeName: string,
  input: ProductFormInput
): Promise<CreateProductResult> {
  const cleanStoreName = clampText(storeName, SCHEMA_LIMITS.MAX_STORE_NAME);
  if (codePointLength(cleanStoreName) < 2) {
    throw new Error('Your seller store name must be at least 2 characters before publishing.');
  }
  const clean = validateProductFields(input);

  // Check if this seller already has a product with the same title + category (including Out-of-Stock items).
  // If so, increase its stock instead of creating a duplicate listing.
  const normalizedIncomingTitle = clean.title.trim().toLowerCase();
  const normalizedIncomingCategory = normalizeCategory(clean.category);

  let matchingExisting: Product | null = null;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'products'), where('sellerId', '==', sellerId), limit(100))
    );
    for (const d of existingSnap.docs) {
      const candidate = d.data() as Product;
      if (
        candidate.title.trim().toLowerCase() === normalizedIncomingTitle &&
        normalizeCategory(candidate.category) === normalizedIncomingCategory
      ) {
        matchingExisting = candidate;
        break;
      }
    }
  } catch {
    // Proceed to create if lookup fails transiently
  }

  if (matchingExisting) {
    const existingPath = `products/${matchingExisting.productId}`;
    const existingSizeMap = getProductSizeStock(matchingExisting);
    const mergedSizes = Array.from(
      new Set<GarmentSize>([...(matchingExisting.sizes || []), ...clean.sizes])
    ).slice(0, 10);

    const incomingAddedTotal = Object.values(clean.sizeStock).reduce(
      (sum, qty) => sum + (Number(qty) || 0),
      0
    );
    const mergedSizeStock = createEmptySizeStock();
    let mergedTotalStock = 0;
    for (const sz of mergedSizes) {
      const prevQty = existingSizeMap[sz] ?? 0;
      const incomingQty = clean.sizeStock[sz] ?? 0;
      const fallbackBump = incomingAddedTotal <= 0 && sz === clean.sizes[0] ? 1 : 0;
      const nextQty = Math.min(SCHEMA_LIMITS.MAX_STOCK, prevQty + incomingQty + fallbackBump);
      mergedSizeStock[sz] = nextQty;
      mergedTotalStock += nextQty;
    }

    try {
      await updateDoc(doc(db, 'products', matchingExisting.productId), {
        storeName: cleanStoreName,
        title: clean.title,
        brand: clean.brand,
        category: clean.category,
        subCategory: clean.subCategory,
        description: clean.description,
        price: clean.price,
        mrp: clean.mrp,
        stock: mergedTotalStock,
        sizes: mergedSizes,
        sizeStock: mergedSizeStock,
        color: clean.color,
        fabric: clean.fabric,
        imageUrl: clean.imageUrl,
        imageUrls: clean.imageUrls,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      return {
        productId: matchingExisting.productId,
        restocked: true,
        totalStock: mergedTotalStock,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, existingPath);
    }
  }

  const productId = generateSafeId('prod');
  const path = `products/${productId}`;
  try {
    await setDoc(doc(db, 'products', productId), {
      productId,
      sellerId,
      storeName: cleanStoreName,
      ...clean,
      soldCount: 0,
      lastOrderId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      productId,
      restocked: false,
      totalStock: clean.stock,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProductListing(
  productId: string,
  storeName: string,
  input: ProductFormInput
): Promise<void> {
  const path = `products/${productId}`;
  const clean = validateProductFields(input);

  try {
    await updateDoc(doc(db, 'products', productId), {
      storeName: clampText(storeName, SCHEMA_LIMITS.MAX_STORE_NAME),
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProductFromExtractedUrl(
  product: Product,
  patch: {
    title?: string;
    brand?: string;
    category?: ProductCategory;
    subCategory?: string;
    description?: string;
    price?: number;
    mrp?: number;
    color?: string;
    fabric?: string;
  }
): Promise<void> {
  const path = `products/${product.productId}`;
  const nextTitle = clampText(patch.title || product.title, SCHEMA_LIMITS.MAX_TITLE);
  const nextBrand = clampText(patch.brand || product.brand, SCHEMA_LIMITS.MAX_BRAND);
  const nextCategory =
    patch.category && VALID_CATEGORIES.includes(patch.category)
      ? patch.category
      : normalizeCategory(product.category);
  const nextSubCategory = clampText(
    patch.subCategory || product.subCategory || 'General',
    SCHEMA_LIMITS.MAX_SUBCATEGORY
  );
  const nextDescription = clampText(
    patch.description && patch.description.trim().length >= 10
      ? patch.description
      : product.description,
    SCHEMA_LIMITS.MAX_DESCRIPTION
  );
  const nextPrice =
    typeof patch.price === 'number' && Number.isFinite(patch.price) && patch.price > 0
      ? Math.min(Math.round(patch.price), SCHEMA_LIMITS.MAX_PRICE)
      : product.price;
  const candidateMrp =
    typeof patch.mrp === 'number' && Number.isFinite(patch.mrp) && patch.mrp >= nextPrice
      ? Math.min(Math.round(patch.mrp), SCHEMA_LIMITS.MAX_PRICE)
      : Math.max(nextPrice, product.mrp);
  const nextColor = clampText(patch.color || product.color || 'Standard', SCHEMA_LIMITS.MAX_COLOR);
  const nextFabric = clampText(
    patch.fabric && patch.fabric.trim().length >= 2 ? patch.fabric : product.fabric || 'Standard',
    SCHEMA_LIMITS.MAX_FABRIC
  );

  try {
    await updateDoc(doc(db, 'products', product.productId), {
      title: nextTitle,
      brand: nextBrand,
      category: nextCategory,
      subCategory: nextSubCategory,
      description: nextDescription,
      price: nextPrice,
      mrp: candidateMrp,
      color: nextColor,
      fabric: nextFabric,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Never hard-deletes a product; sets total & per-size stock to 0 so it stays visible
 * in the catalog as "Out of Stock" and can be restocked whenever added again.
 */
export async function markProductOutOfStock(product: Product): Promise<void> {
  const path = `products/${product.productId}`;
  const sizes: GarmentSize[] =
    Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['Standard'];
  const zeroSizeStock = createEmptySizeStock();
  for (const sz of sizes) {
    zeroSizeStock[sz] = 0;
  }

  try {
    await updateDoc(doc(db, 'products', product.productId), {
      stock: 0,
      sizes,
      sizeStock: zeroSizeStock,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function increaseProductStock(product: Product, addQty = 1): Promise<number> {
  const path = `products/${product.productId}`;
  const bump = Math.max(1, Math.floor(addQty));
  const sizes: GarmentSize[] =
    Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['Standard'];
  const existingMap = getProductSizeStock(product);
  const nextSizeStock = createEmptySizeStock();
  let totalStock = 0;

  sizes.forEach((sz, idx) => {
    const prevQty = existingMap[sz] ?? 0;
    const nextQty = Math.min(SCHEMA_LIMITS.MAX_STOCK, prevQty + (idx === 0 ? bump : 0));
    nextSizeStock[sz] = nextQty;
    totalStock += nextQty;
  });

  try {
    await updateDoc(doc(db, 'products', product.productId), {
      stock: totalStock,
      sizes,
      sizeStock: nextSizeStock,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    return totalStock;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addOrIncrementCartItem(
  userId: string,
  product: Product,
  size: GarmentSize,
  existingCart: CartItem[]
): Promise<void> {
  const sizeAvailable = getSizeAvailableStock(product, size);
  if (sizeAvailable <= 0) {
    throw new Error(`${size} is currently out of stock.`);
  }
  const safeSizeKey = size.replace(/\s+/g, '_');
  const cartItemId = `${product.productId}_${safeSizeKey}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `users/${userId}/cart/${cartItemId}`;
  try {
    const existing = existingCart.find((c) => c.cartItemId === cartItemId);
    const ref = doc(db, 'users', userId, 'cart', cartItemId);
    if (existing) {
      const nextQty = Math.min(existing.quantity + 1, SCHEMA_LIMITS.MAX_QUANTITY, sizeAvailable);
      await updateDoc(ref, {
        quantity: nextQty,
        price: product.price,
        mrp: product.mrp,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId,
        productId: product.productId,
        sellerId: product.sellerId,
        storeName: clampText(product.storeName, SCHEMA_LIMITS.MAX_STORE_NAME),
        title: clampText(product.title, SCHEMA_LIMITS.MAX_TITLE),
        brand: clampText(product.brand, SCHEMA_LIMITS.MAX_BRAND),
        imageUrl: clampText(product.imageUrl, SCHEMA_LIMITS.MAX_IMAGE_URL),
        size,
        color: clampText(product.color, SCHEMA_LIMITS.MAX_COLOR),
        price: product.price,
        mrp: product.mrp,
        quantity: 1,
        addedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCartItemQuantity(
  userId: string,
  cartItemId: string,
  quantity: number
): Promise<void> {
  const path = `users/${userId}/cart/${cartItemId}`;
  try {
    const ref = doc(db, 'users', userId, 'cart', cartItemId);
    if (quantity <= 0) {
      await deleteDoc(ref);
      return;
    }
    const clamped = Math.min(Math.max(1, Math.floor(quantity)), SCHEMA_LIMITS.MAX_QUANTITY);
    await updateDoc(ref, {
      quantity: clamped,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeCartItem(userId: string, cartItemId: string): Promise<void> {
  const path = `users/${userId}/cart/${cartItemId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'cart', cartItemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleWishlistProduct(
  userId: string,
  product: Product,
  isWishlisted: boolean
): Promise<void> {
  const wishlistId = product.productId;
  const path = `users/${userId}/wishlist/${wishlistId}`;
  try {
    const ref = doc(db, 'users', userId, 'wishlist', wishlistId);
    if (isWishlisted) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        userId,
        productId: product.productId,
        title: clampText(product.title, SCHEMA_LIMITS.MAX_TITLE),
        brand: clampText(product.brand, SCHEMA_LIMITS.MAX_BRAND),
        category: product.category,
        price: product.price,
        mrp: product.mrp,
        imageUrl: clampText(product.imageUrl, SCHEMA_LIMITS.MAX_IMAGE_URL),
        addedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isWishlisted ? OperationType.DELETE : OperationType.CREATE, path);
  }
}

export interface CreatedOrderSummary {
  orderId: string;
  orderNumber: string;
  sellerId: string;
  storeName: string;
  productId: string;
  productTitle: string;
  category: string;
  size: GarmentSize;
  quantity: number;
  totalAmount: number;
}

export interface CheckoutInput {
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  shippingAddress: string;
  shippingCity: string;
  shippingPostalCode: string;
  paymentMethod: PaymentMethod;
  cartItems: CartItem[];
  productsById: Record<string, Product>;
  onOrderCreated?: (order: CreatedOrderSummary) => void;
}

export async function placeOrdersFromCart(input: CheckoutInput): Promise<string[]> {
  const buyerName = clampText(input.buyerName, SCHEMA_LIMITS.MAX_DISPLAY_NAME);
  const buyerPhone = clampText(input.buyerPhone, SCHEMA_LIMITS.MAX_PHONE);
  const shippingAddress = clampText(input.shippingAddress, SCHEMA_LIMITS.MAX_ADDRESS);
  const shippingCity = clampText(input.shippingCity, SCHEMA_LIMITS.MAX_CITY);
  const shippingPostalCode = clampText(input.shippingPostalCode, SCHEMA_LIMITS.MAX_POSTAL);

  if (
    buyerName.length < 1 ||
    buyerPhone.length < 6 ||
    shippingAddress.length < 4 ||
    shippingCity.length < 2 ||
    shippingPostalCode.length < 4
  ) {
    throw new Error(
      'Please enter a valid name, 6+ digit phone, full address, city, and 4+ digit PIN code.'
    );
  }

  try {
    const createdOrderNumbers: string[] = [];

    for (const item of input.cartItems) {
      // Always read live product document from Firestore so stock, sizeStock, soldCount,
      // status, and sellerId are never stale compared to server-side security rules.
      const productRef = doc(db, 'products', item.productId);
      const liveProdSnap = await getDoc(productRef);
      if (!liveProdSnap.exists()) {
        throw new Error(`Product "${item.title}" is no longer available.`);
      }
      const product = liveProdSnap.data() as Product;

      if (product.status !== 'active') {
        throw new Error(`"${product.title}" is currently paused by the seller.`);
      }

      const sellerId = product.sellerId || item.sellerId;
      const sellerSnap = await getDoc(doc(db, 'sellers', sellerId));
      if (!sellerSnap.exists()) {
        throw new Error(`The seller store for "${product.title}" is currently unavailable.`);
      }

      const quantity = Math.min(
        SCHEMA_LIMITS.MAX_QUANTITY,
        Math.max(1, Math.floor(Number(item.quantity) || 1))
      );

      const rawSizeStock =
        product.sizeStock && typeof product.sizeStock === 'object' ? product.sizeStock : null;
      const hasStoredSizeStock = Boolean(rawSizeStock && Object.keys(rawSizeStock).length > 0);
      const orderSize: GarmentSize = VALID_SIZES.includes(item.size)
        ? item.size
        : product.sizes?.[0] && VALID_SIZES.includes(product.sizes[0])
          ? product.sizes[0]
          : 'Standard';

      const liveTotalStock = Math.max(0, Math.floor(Number(product.stock) || 0));
      const liveSoldCount = Math.max(0, Math.floor(Number(product.soldCount) || 0));

      let currentSizeQty = liveTotalStock;
      const preservedSizeStock: Record<string, number> = {};
      let sizeStockSum = 0;

      if (hasStoredSizeStock && rawSizeStock) {
        for (const [k, v] of Object.entries(rawSizeStock)) {
          const cleanV = Math.max(0, Math.floor(Number(v) || 0));
          preservedSizeStock[k] = cleanV;
          sizeStockSum += cleanV;
        }
        currentSizeQty = preservedSizeStock[orderSize] ?? 0;
      }

      if (hasStoredSizeStock && !(orderSize in preservedSizeStock)) {
        throw new Error(
          `Selected option "${orderSize}" is no longer offered for "${product.title}". Please remove it from your bag and re-add it.`
        );
      }
      if (currentSizeQty < quantity) {
        throw new Error(
          currentSizeQty <= 0
            ? `${orderSize} is sold out for "${product.title}".`
            : `Only ${currentSizeQty} left in ${orderSize} for "${product.title}".`
        );
      }
      if (liveTotalStock < quantity) {
        throw new Error(`Only ${liveTotalStock} left in stock for "${product.title}".`);
      }

      const orderId = generateSafeId('ord');
      const orderNumber = generateOrderNumber();

      const unitPrice = sanitizePositiveNumber(
        product.price || item.price,
        SCHEMA_LIMITS.MAX_PRICE
      );
      const totalAmount = unitPrice * quantity;
      const platformFee = Math.round(totalAmount * PLATFORM_FEE_RATE);
      const sellerNetAmount = totalAmount - platformFee;

      const storeNameRaw = clampText(
        product.storeName || item.storeName || 'D-Zone Partner',
        SCHEMA_LIMITS.MAX_STORE_NAME
      );
      const storeName = storeNameRaw.length >= 2 ? storeNameRaw : 'D-Zone Partner';
      const productTitleRaw = clampText(
        product.title || item.title || 'D-Zone Item',
        SCHEMA_LIMITS.MAX_TITLE
      );
      const productTitle = productTitleRaw.length >= 2 ? productTitleRaw : 'D-Zone Item';
      const productImage =
        clampText(product.imageUrl || item.imageUrl || '', SCHEMA_LIMITS.MAX_IMAGE_URL) ||
        'https://dzone.in/placeholder.png';

      const orderPayload = {
        orderId,
        orderNumber,
        buyerId: input.buyerId,
        buyerName,
        buyerPhone,
        shippingAddress,
        shippingCity,
        shippingPostalCode,
        sellerId,
        storeName,
        productId: product.productId || item.productId,
        productTitle,
        productImage,
        size: orderSize,
        quantity,
        unitPrice,
        totalAmount,
        platformFee,
        sellerNetAmount,
        paymentMethod: input.paymentMethod,
        status: 'placed',
        trackingCode: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const nextStock = liveTotalStock - quantity;
      const nextSold = liveSoldCount + quantity;

      const productUpdate: Record<string, unknown> = {
        stock: nextStock,
        soldCount: nextSold,
        lastOrderId: orderId,
        updatedAt: serverTimestamp(),
      };
      if (hasStoredSizeStock) {
        productUpdate.sizeStock = {
          ...preservedSizeStock,
          [orderSize]: Math.max(0, currentSizeQty - quantity),
        };
      }

      const sizeStockMatchesTotal = !hasStoredSizeStock || sizeStockSum === liveTotalStock;

      // Primary path: atomic 3-write batch (order create + live product stock decrement + cart cleanup)
      const atomicBatch = writeBatch(db);
      atomicBatch.set(doc(db, 'orders', orderId), orderPayload);
      if (sizeStockMatchesTotal) {
        atomicBatch.update(productRef, productUpdate);
      }
      atomicBatch.delete(doc(db, 'users', input.buyerId, 'cart', item.cartItemId));

      try {
        await atomicBatch.commit();
      } catch (batchErr) {
        const errCode =
          batchErr && typeof batchErr === 'object' && 'code' in batchErr
            ? String((batchErr as { code?: unknown }).code)
            : '';
        // If an older/legacy product doc failed product-update rule checks while order creation itself
        // is valid, place the order and clear cart so the buyer is never blocked by legacy catalog data.
        if (sizeStockMatchesTotal && errCode === 'permission-denied') {
          const orderOnlyBatch = writeBatch(db);
          orderOnlyBatch.set(doc(db, 'orders', orderId), orderPayload);
          orderOnlyBatch.delete(doc(db, 'users', input.buyerId, 'cart', item.cartItemId));
          await orderOnlyBatch.commit();
        } else {
          throw batchErr;
        }
      }

      createdOrderNumbers.push(orderNumber);
      if (input.onOrderCreated) {
        input.onOrderCreated({
          orderId,
          orderNumber,
          sellerId,
          storeName,
          productId: product.productId || item.productId,
          productTitle,
          category: String(product.category || 'Multi-Category'),
          size: orderSize,
          quantity,
          totalAmount,
        });
      }
    }

    return createdOrderNumbers;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('stock') ||
        error.message.includes('sold out') ||
        error.message.includes('Only ') ||
        error.message.includes('no longer available') ||
        error.message.includes('no longer offered') ||
        error.message.includes('paused by the seller') ||
        error.message.includes('currently unavailable') ||
        error.message.includes('Please enter a valid name'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'orders');
  }
}

export async function advanceOrderStatusBySeller(
  order: Order,
  nextStatus: OrderStatus,
  trackingCode?: string
): Promise<void> {
  const path = `orders/${order.orderId}`;
  const resolvedTracking = clampText(
    trackingCode !== undefined ? trackingCode : order.trackingCode,
    SCHEMA_LIMITS.MAX_TRACKING
  );
  const orderRef = doc(db, 'orders', order.orderId);

  try {
    await updateDoc(orderRef, {
      status: nextStatus,
      trackingCode: resolvedTracking,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    // Compatibility fallback when Firebase Console still has older rules requiring packed -> shipped -> delivered
    if (order.status === 'packed' && nextStatus === 'delivered' && code === 'permission-denied') {
      try {
        await updateDoc(orderRef, {
          status: 'shipped',
          trackingCode: resolvedTracking,
          updatedAt: serverTimestamp(),
        });
        await updateDoc(orderRef, {
          status: 'delivered',
          trackingCode: resolvedTracking,
          updatedAt: serverTimestamp(),
        });
        return;
      } catch (fallbackError) {
        handleFirestoreError(fallbackError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelOrderByBuyer(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function requestSellerPayout(
  sellerId: string,
  amount: number,
  method: PayoutMethod,
  payoutAccount: SellerPayoutAccount | null,
  note: string
): Promise<string> {
  if (!payoutAccount) {
    throw new Error('Please save your bank or UPI settlement profile before requesting a payout.');
  }
  if (method === 'UPI Instant' && !payoutAccount.upiId.trim()) {
    throw new Error('Please add your UPI handle in your settlement profile first.');
  }

  const payoutId = generateSafeId('pay');
  const path = `payouts/${payoutId}`;
  try {
    const destinationMasked =
      method === 'UPI Instant'
        ? clampText(payoutAccount.upiId, 80)
        : clampText(`${payoutAccount.bankName} •••• ${payoutAccount.accountLast4}`, 80);

    const referenceNo = generatePayoutRef();

    await setDoc(doc(db, 'payouts', payoutId), {
      payoutId,
      sellerId,
      amount: sanitizePositiveNumber(amount, 50000000),
      method,
      destinationMasked,
      referenceNo,
      status: 'requested',
      note: clampText(note || 'Seller earnings withdrawal', SCHEMA_LIMITS.MAX_NOTE),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return referenceNo;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markPayoutSettled(payoutId: string): Promise<void> {
  const path = `payouts/${payoutId}`;
  try {
    await updateDoc(doc(db, 'payouts', payoutId), {
      status: 'settled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function advancePayoutStatusByAdmin(
  payoutId: string,
  status: 'processing' | 'settled'
): Promise<void> {
  const path = `payouts/${payoutId}`;
  try {
    await updateDoc(doc(db, 'payouts', payoutId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserAccountModeByAdmin(
  uid: string,
  accountMode: AccountMode
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      accountMode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface EmployeeFormInput {
  fullName: string;
  email: string;
  phone: string;
  roleTitle: string;
  department: EmployeeDepartment;
  monthlySalary: number;
  status: EmployeeStatus;
  joinedDate: string;
  notes: string;
}

function validateEmployeeFields(input: EmployeeFormInput) {
  const fullName = clampText(input.fullName, 80);
  const email = clampText(input.email, 160);
  const phone = clampText(input.phone, 24);
  const roleTitle = clampText(input.roleTitle, 80);
  const joinedDate = clampText(
    input.joinedDate || new Date().toISOString().slice(0, 10),
    20
  );
  const notes = clampText(input.notes, 240);

  if (fullName.length < 2) {
    throw new Error('Employee full name must be at least 2 characters.');
  }
  if (email.length < 3 || !email.includes('@')) {
    throw new Error('Please enter a valid employee email address.');
  }
  if (roleTitle.length < 2) {
    throw new Error('Please enter a valid job title (at least 2 characters).');
  }
  if (joinedDate.length < 4) {
    throw new Error('Please enter a valid joining date.');
  }

  const department = VALID_EMPLOYEE_DEPARTMENTS.includes(input.department)
    ? input.department
    : 'Operations';
  const status = VALID_EMPLOYEE_STATUSES.includes(input.status) ? input.status : 'active';
  const rawSalary = Number(input.monthlySalary);
  const monthlySalary =
    Number.isFinite(rawSalary) && rawSalary >= 0
      ? Math.min(Math.round(rawSalary), 10000000)
      : 0;

  return {
    fullName,
    email,
    phone,
    roleTitle,
    department,
    monthlySalary,
    status,
    joinedDate,
    notes,
  };
}

export async function createEmployee(input: EmployeeFormInput): Promise<string> {
  const employeeId = generateSafeId('emp');
  const path = `employees/${employeeId}`;
  const clean = validateEmployeeFields(input);

  try {
    await setDoc(doc(db, 'employees', employeeId), {
      employeeId,
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return employeeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEmployee(
  employeeId: string,
  input: EmployeeFormInput
): Promise<void> {
  const path = `employees/${employeeId}`;
  const clean = validateEmployeeFields(input);

  try {
    await updateDoc(doc(db, 'employees', employeeId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEmployee(employeeId: string): Promise<void> {
  const path = `employees/${employeeId}`;
  try {
    await deleteDoc(doc(db, 'employees', employeeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface FinanceEntryFormInput {
  type: FinanceEntryType;
  category: FinanceCategory;
  amount: number;
  accountName: FinanceAccount;
  counterparty: string;
  relatedUserId: string;
  entryDate: string;
  notes: string;
}

export async function createFinanceEntry(input: FinanceEntryFormInput): Promise<string> {
  const entryId = generateSafeId('fin');
  const path = `financeLedger/${entryId}`;

  const type = VALID_FINANCE_TYPES.includes(input.type) ? input.type : 'expense';
  const category = VALID_FINANCE_CATEGORIES.includes(input.category)
    ? input.category
    : 'Other';
  const accountName = VALID_FINANCE_ACCOUNTS.includes(input.accountName)
    ? input.accountName
    : 'Bank';
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 50000000) {
    throw new Error('Please enter a valid transaction amount greater than 0.');
  }
  const entryDate = clampText(
    input.entryDate || new Date().toISOString().slice(0, 10),
    20
  );
  if (entryDate.length < 4) {
    throw new Error('Please enter a valid entry date.');
  }

  try {
    await setDoc(doc(db, 'financeLedger', entryId), {
      entryId,
      type,
      category,
      amount: Math.round(amount),
      accountName,
      counterparty: clampText(input.counterparty, 100),
      relatedUserId: clampText(input.relatedUserId, 128),
      entryDate,
      notes: clampText(input.notes, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteFinanceEntry(entryId: string): Promise<void> {
  const path = `financeLedger/${entryId}`;
  try {
    await deleteDoc(doc(db, 'financeLedger', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
