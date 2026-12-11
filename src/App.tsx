import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { BuyerAccountView } from './components/BuyerAccountView';
import { BuyerStorefront } from './components/BuyerStorefront';
import { CartDrawer } from './components/CartDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlossyViewTransition } from './components/GlossySurface';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Navbar } from './components/Navbar';
import { ProductDetailModal } from './components/ProductDetailModal';
import { RoleSelectorScreen } from './components/RoleSelectorScreen';
import { SellerDashboard } from './components/SellerDashboard';
import { WishlistDrawer } from './components/WishlistDrawer';
import {
  auth,
  db,
  formatAuthError,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutAccount,
} from './lib/firebase';
import {
  addOrIncrementCartItem,
  ensureUserProfileExists,
  toggleWishlistProduct,
} from './lib/storeService';
import {
  getFirstInStockSize,
  isAdminEmail,
  type AccountMode,
  type AppView,
  type CartItem,
  type Employee,
  type FinanceEntry,
  type GarmentSize,
  type Order,
  type Payout,
  type Product,
  type ProductCategory,
  type SellerPayoutAccount,
  type SellerStore,
  type UserProfile,
  type UserRole,
  type WishlistItem,
} from './types';

const LEGACY_SEEDED_PRODUCT_IDS = new Set([
  'divine-banarasi-ruby-saree',
  'divine-camel-wool-trench',
  'divine-ivory-linen-bandhgala',
  'divine-plum-chanderi-anarkali',
  'divine-sandstone-gala-blazer',
  'divine-selvedge-indigo-overshirt',
]);

function isLegacySeededRecord(productId?: string, imageUrl?: string): boolean {
  if (productId && LEGACY_SEEDED_PRODUCT_IDS.has(productId)) return true;
  if (typeof imageUrl === 'string' && imageUrl.startsWith('/src/assets/images/')) return true;
  return false;
}

function sortByCreatedDesc<T extends { createdAt?: Timestamp | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const am = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const bm = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return bm - am;
  });
}

const ROLE_STORAGE_PREFIX = 'dzone_session_role_';

function readSessionRole(uid: string, canAdmin: boolean): UserRole | null {
  try {
    const raw = window.sessionStorage.getItem(`${ROLE_STORAGE_PREFIX}${uid}`);
    if (raw === 'buyer' || raw === 'seller') return raw;
    if (raw === 'admin' && canAdmin) return 'admin';
    return null;
  } catch {
    return null;
  }
}

function writeSessionRole(uid: string, role: UserRole | null) {
  try {
    const key = `${ROLE_STORAGE_PREFIX}${uid}`;
    if (role) {
      window.sessionStorage.setItem(key, role);
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // ignore storage restrictions
  }
}

function DivineFashionsApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [sessionRole, setSessionRole] = useState<UserRole | null>(null);
  const [rolePickerOpen, setRolePickerOpen] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('shop');
  const [activeCategory, setActiveCategory] = useState<'All' | ProductCategory>('All');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authDefaultMode, setAuthDefaultMode] = useState<AccountMode>('buyer');
  const [toast, setToast] = useState<string | null>(null);

  // Real synced Firestore state only
  const [liveProducts, setLiveProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [sellerStore, setSellerStore] = useState<SellerStore | null>(null);
  const [payoutAccount, setPayoutAccount] = useState<SellerPayoutAccount | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<Order[]>([]);
  const [sellerProducts, setSellerProducts] = useState<Product[]>([]);
  const [sellerOrders, setSellerOrders] = useState<Order[]>([]);
  const [sellerPayouts, setSellerPayouts] = useState<Payout[]>([]);

  // Admin-only live Firestore state
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allSellers, setAllSellers] = useState<SellerStore[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [allPayouts, setAllPayouts] = useState<Payout[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [financeLedger, setFinanceLedger] = useState<FinanceEntry[]>([]);

  const purgedDocsRef = useRef<Set<string>>(new Set());
  const ensuringProfileUidRef = useRef<string | null>(null);

  const purgeLegacyDocOnce = (key: string, ref: DocumentReference) => {
    if (purgedDocsRef.current.has(key)) return;
    purgedDocsRef.current.add(key);
    void deleteDoc(ref).catch(() => {});
  };

  const showToast = (message: string) => {
    setToast(message);
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Role Resolution: Signed-in users explicitly pick Buyer, Seller, or (if authorized) Admin
  const isAdmin = Boolean(firebaseUser && isAdminEmail(firebaseUser.email));
  const showRoleChooser = Boolean(firebaseUser && (sessionRole === null || rolePickerOpen));
  const userRole: UserRole = !firebaseUser
    ? 'buyer'
    : sessionRole === 'admin' && isAdmin
      ? 'admin'
      : sessionRole === 'seller'
        ? 'seller'
        : 'buyer';

  // Enforce strict role-isolated page visibility
  useEffect(() => {
    if (showRoleChooser) {
      setCartOpen(false);
      setWishlistOpen(false);
      setSelectedProduct(null);
      return;
    }
    if (userRole === 'admin') {
      if (activeView !== 'admin') setActiveView('admin');
      setCartOpen(false);
      setWishlistOpen(false);
      setSelectedProduct(null);
    } else if (userRole === 'seller') {
      if (activeView !== 'seller') setActiveView('seller');
      setCartOpen(false);
      setWishlistOpen(false);
      setSelectedProduct(null);
    } else {
      if (activeView === 'admin' || activeView === 'seller') {
        setActiveView('shop');
      }
    }
  }, [userRole, activeView, showRoleChooser]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setSessionRole(null);
        setRolePickerOpen(false);
        setUserProfile(null);
        setProfileLoaded(false);
        setSellerStore(null);
        setPayoutAccount(null);
        setCartItems([]);
        setWishlistItems([]);
        setBuyerOrders([]);
        setSellerProducts([]);
        setSellerOrders([]);
        setSellerPayouts([]);
        setAllUsers([]);
        setAllSellers([]);
        setAllProducts([]);
        setAllOrders([]);
        setAllPayouts([]);
        setEmployees([]);
        setFinanceLedger([]);
      } else {
        const restored = readSessionRole(user.uid, isAdminEmail(user.email));
        setSessionRole(restored);
        if (!restored) {
          setRolePickerOpen(true);
        }
      }
    });
    return unsubscribe;
  }, []);

  // Buyer catalog listener (only when auth is ready, viewing as Buyer, and not in role chooser)
  useEffect(() => {
    if (!authReady || showRoleChooser || userRole !== 'buyer') return;
    setLoadingProducts(true);
    const productsQuery = query(
      collection(db, 'products'),
      where('status', '==', 'active'),
      limit(60)
    );
    const unsubscribe = onSnapshot(
      productsQuery,
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data() as Product)
          .filter((p) => !isLegacySeededRecord(p.productId, p.imageUrl));
        setLiveProducts(sortByCreatedDesc(docs));
        setLoadingProducts(false);
      },
      (error) => {
        setLoadingProducts(false);
        handleFirestoreError(error, OperationType.LIST, 'products');
      }
    );
    return unsubscribe;
  }, [authReady, userRole, showRoleChooser]);

  const uid = firebaseUser?.uid ?? null;

  // Identity listeners for signed-in user (profile + sellerStore check for role resolution)
  useEffect(() => {
    if (!authReady || !uid) return;

    setProfileLoaded(false);
    setUserProfile(null);
    setSellerStore(null);

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
          setProfileLoaded(true);
        } else if (!snap.metadata.fromCache) {
          setUserProfile(null);
          setProfileLoaded(true);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, `users/${uid}`)
    );

    const unsubSellerStore = onSnapshot(
      doc(db, 'sellers', uid),
      (snap) => {
        setSellerStore(snap.exists() ? (snap.data() as SellerStore) : null);
      },
      (error) => handleFirestoreError(error, OperationType.GET, `sellers/${uid}`)
    );

    return () => {
      unsubProfile();
      unsubSellerStore();
    };
  }, [authReady, uid]);

  // Buyer-only listeners
  useEffect(() => {
    if (!authReady || !uid || showRoleChooser || userRole !== 'buyer') {
      setCartItems([]);
      setWishlistItems([]);
      setBuyerOrders([]);
      return;
    }

    const unsubCart = onSnapshot(
      query(collection(db, 'users', uid, 'cart'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const allDocs = snap.docs.map((d) => ({
          cartItemId: d.id,
          ...(d.data() as Omit<CartItem, 'cartItemId'>),
        }));
        const stale = allDocs.filter((c) => isLegacySeededRecord(c.productId, c.imageUrl));
        for (const item of stale) {
          purgeLegacyDocOnce(
            `cart:${uid}:${item.cartItemId}`,
            doc(db, 'users', uid, 'cart', item.cartItemId)
          );
        }
        setCartItems(allDocs.filter((c) => !isLegacySeededRecord(c.productId, c.imageUrl)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/cart`)
    );

    const unsubWishlist = onSnapshot(
      query(collection(db, 'users', uid, 'wishlist'), where('userId', '==', uid), limit(50)),
      (snap) => {
        const allDocs = snap.docs.map((d) => ({
          wishlistId: d.id,
          ...(d.data() as Omit<WishlistItem, 'wishlistId'>),
        }));
        const stale = allDocs.filter((w) => isLegacySeededRecord(w.productId, w.imageUrl));
        for (const item of stale) {
          purgeLegacyDocOnce(
            `wishlist:${uid}:${item.wishlistId}`,
            doc(db, 'users', uid, 'wishlist', item.wishlistId)
          );
        }
        setWishlistItems(allDocs.filter((w) => !isLegacySeededRecord(w.productId, w.imageUrl)));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/wishlist`)
    );

    const unsubBuyerOrders = onSnapshot(
      query(collection(db, 'orders'), where('buyerId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as Order);
        setBuyerOrders(sortByCreatedDesc(docs));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'orders')
    );

    return () => {
      unsubCart();
      unsubWishlist();
      unsubBuyerOrders();
    };
  }, [authReady, uid, userRole, showRoleChooser]);

  // Seller-only listeners
  useEffect(() => {
    if (!authReady || !uid || showRoleChooser || userRole !== 'seller') {
      setPayoutAccount(null);
      setSellerProducts([]);
      setSellerOrders([]);
      setSellerPayouts([]);
      return;
    }

    const unsubPayoutAccount = onSnapshot(
      doc(db, 'sellers', uid, 'payoutProfile', 'account'),
      (snap) => {
        setPayoutAccount(snap.exists() ? (snap.data() as SellerPayoutAccount) : null);
      },
      (error) =>
        handleFirestoreError(error, OperationType.GET, `sellers/${uid}/payoutProfile/account`)
    );

    const unsubSellerProducts = onSnapshot(
      query(collection(db, 'products'), where('sellerId', '==', uid), limit(50)),
      (snap) => {
        const allDocs = snap.docs.map((d) => d.data() as Product);
        const legacyDocs = allDocs.filter((p) => isLegacySeededRecord(p.productId, p.imageUrl));
        for (const oldProd of legacyDocs) {
          purgeLegacyDocOnce(`product:${oldProd.productId}`, doc(db, 'products', oldProd.productId));
        }
        const realDocs = allDocs.filter((p) => !isLegacySeededRecord(p.productId, p.imageUrl));
        setSellerProducts(sortByCreatedDesc(realDocs));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'products')
    );

    const unsubSellerOrders = onSnapshot(
      query(collection(db, 'orders'), where('sellerId', '==', uid), limit(60)),
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as Order);
        setSellerOrders(sortByCreatedDesc(docs));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'orders')
    );

    const unsubSellerPayouts = onSnapshot(
      query(collection(db, 'payouts'), where('sellerId', '==', uid), limit(50)),
      (snap) => {
        const docs = snap.docs.map((d) => d.data() as Payout);
        setSellerPayouts(sortByCreatedDesc(docs));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'payouts')
    );

    return () => {
      unsubPayoutAccount();
      unsubSellerProducts();
      unsubSellerOrders();
      unsubSellerPayouts();
    };
  }, [authReady, uid, userRole, showRoleChooser]);

  // Admin-only listeners (never mounted when Admin is browsing as Buyer or Seller, or for non-admins)
  useEffect(() => {
    if (!authReady || !uid || !isAdmin || showRoleChooser || userRole !== 'admin') {
      setAllUsers([]);
      setAllSellers([]);
      setAllProducts([]);
      setAllOrders([]);
      setAllPayouts([]);
      setEmployees([]);
      setFinanceLedger([]);
      return;
    }

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snap) => setAllUsers(sortByCreatedDesc(snap.docs.map((d) => d.data() as UserProfile))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'users')
    );

    const unsubSellers = onSnapshot(
      query(collection(db, 'sellers'), limit(200)),
      (snap) => setAllSellers(sortByCreatedDesc(snap.docs.map((d) => d.data() as SellerStore))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'sellers')
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), limit(200)),
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data() as Product)
          .filter((p) => !isLegacySeededRecord(p.productId, p.imageUrl));
        setAllProducts(sortByCreatedDesc(docs));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'products')
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), limit(250)),
      (snap) => setAllOrders(sortByCreatedDesc(snap.docs.map((d) => d.data() as Order))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'orders')
    );

    const unsubPayouts = onSnapshot(
      query(collection(db, 'payouts'), limit(200)),
      (snap) => setAllPayouts(sortByCreatedDesc(snap.docs.map((d) => d.data() as Payout))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'payouts')
    );

    const unsubEmployees = onSnapshot(
      query(collection(db, 'employees'), limit(200)),
      (snap) => setEmployees(sortByCreatedDesc(snap.docs.map((d) => d.data() as Employee))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'employees')
    );

    const unsubFinance = onSnapshot(
      query(collection(db, 'financeLedger'), limit(250)),
      (snap) => setFinanceLedger(sortByCreatedDesc(snap.docs.map((d) => d.data() as FinanceEntry))),
      (error) => handleFirestoreError(error, OperationType.LIST, 'financeLedger')
    );

    return () => {
      unsubUsers();
      unsubSellers();
      unsubProducts();
      unsubOrders();
      unsubPayouts();
      unsubEmployees();
      unsubFinance();
    };
  }, [authReady, uid, isAdmin, userRole, showRoleChooser]);

  // Auto-provision user profile if authenticated user lacks one yet
  useEffect(() => {
    if (
      authReady &&
      firebaseUser &&
      profileLoaded &&
      !userProfile &&
      ensuringProfileUidRef.current !== firebaseUser.uid
    ) {
      ensuringProfileUidRef.current = firebaseUser.uid;
      void ensureUserProfileExists(firebaseUser, 'buyer').catch(() => {
        ensuringProfileUidRef.current = null;
      });
    }
  }, [authReady, firebaseUser, profileLoaded, userProfile]);

  const productsById = useMemo(() => {
    const map: Record<string, Product> = {};
    for (const p of liveProducts) {
      map[p.productId] = p;
    }
    return map;
  }, [liveProducts]);

  const bagCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const openAuthForMode = (mode: AccountMode) => {
    setAuthDefaultMode(mode);
    setAuthModalOpen(true);
  };

  const handleAfterGoogleSignIn = (user: User) => {
    writeSessionRole(user.uid, null);
    setSessionRole(null);
    setRolePickerOpen(true);
    setCartOpen(false);
    setWishlistOpen(false);
    setSelectedProduct(null);
    void ensureUserProfileExists(user, 'buyer').catch(() => {});
  };

  const handleSelectRole = (role: UserRole) => {
    if (!firebaseUser) return;
    const resolvedRole: UserRole = role === 'admin' && !isAdmin ? 'buyer' : role;
    writeSessionRole(firebaseUser.uid, resolvedRole);
    setSessionRole(resolvedRole);
    setRolePickerOpen(false);
    if (resolvedRole === 'admin') {
      setActiveView('admin');
      showToast('Opened D-Zone Admin Console.');
    } else if (resolvedRole === 'seller') {
      setActiveView('seller');
      showToast('Opened D-Zone Seller Hub.');
    } else {
      setActiveView('shop');
      showToast('Opened D-Zone Buyer Storefront.');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenRolePicker = () => {
    if (!firebaseUser) {
      openAuthForMode('buyer');
      return;
    }
    setCartOpen(false);
    setWishlistOpen(false);
    setSelectedProduct(null);
    setRolePickerOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGlobalSwitchAccount = async () => {
    try {
      const cred = await signInWithGoogle();
      handleAfterGoogleSignIn(cred.user);
      showToast(
        `Signed in as ${cred.user.email || cred.user.displayName || 'account'}. Choose your workspace.`
      );
    } catch (err) {
      showToast(formatAuthError(err));
    }
  };

  const handleGlobalSignOut = async () => {
    const currentUid = firebaseUser?.uid;
    try {
      if (currentUid) writeSessionRole(currentUid, null);
      setSessionRole(null);
      setRolePickerOpen(false);
      await signOutAccount();
      showToast('Signed out cleanly.');
    } catch (err) {
      showToast(formatAuthError(err));
    }
  };

  const ensureSignedInBuyer = async (): Promise<boolean> => {
    if (!firebaseUser) {
      openAuthForMode('buyer');
      showToast('Sign in with Google to sync your bag and wishlist across devices.');
      return false;
    }
    if (!userProfile) {
      await ensureUserProfileExists(firebaseUser, 'buyer');
    }
    return true;
  };

  const handleAddToBag = async (product: Product, size: GarmentSize) => {
    if (!(await ensureSignedInBuyer()) || !firebaseUser) return;
    try {
      await addOrIncrementCartItem(firebaseUser.uid, product, size, cartItems);
      showToast(`Added ${product.title} (${size}) to your synced bag.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add item to bag.');
    }
  };

  const handleBuyNow = async (product: Product, size: GarmentSize) => {
    if (!(await ensureSignedInBuyer()) || !firebaseUser) return;
    try {
      await addOrIncrementCartItem(firebaseUser.uid, product, size, cartItems);
      setSelectedProduct(null);
      setCartOpen(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add item to bag.');
    }
  };

  const handleToggleWishlist = async (product: Product) => {
    if (!(await ensureSignedInBuyer()) || !firebaseUser) return;
    const exists = wishlistItems.some((w) => w.productId === product.productId);
    await toggleWishlistProduct(firebaseUser.uid, product, exists);
    showToast(exists ? 'Removed from wishlist.' : `Saved ${product.title} to wishlist.`);
  };

  return (
    <div
      className={`min-h-screen bg-[#FAF9F7] text-[#171514] ${
        userRole === 'buyer'
          ? 'pb-[calc(3.75rem+env(safe-area-inset-bottom,0px))] md:pb-0'
          : 'pb-6'
      }`}
    >
      <Navbar
        userRole={userRole}
        activeView={activeView}
        activeCategory={activeCategory}
        bagCount={bagCount}
        isSignedIn={Boolean(firebaseUser)}
        choosingRole={showRoleChooser}
        onNavigateView={(view) => {
          if (showRoleChooser) return;
          if (userRole === 'admin') {
            setActiveView('admin');
          } else if (userRole === 'seller') {
            setActiveView('seller');
          } else if (view === 'shop' || view === 'orders') {
            setActiveView(view);
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onQuickCategory={(cat) => {
          setActiveCategory(cat);
          if (!showRoleChooser && userRole === 'buyer') {
            setActiveView('shop');
            window.setTimeout(() => {
              if (cat === 'All') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } else {
                const el = document.getElementById('dzone-catalog');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }
            }, 60);
          }
        }}
        onOpenBag={() => setCartOpen(true)}
        onOpenAuth={() => openAuthForMode('buyer')}
        onOpenRolePicker={handleOpenRolePicker}
        onSwitchAccount={() => void handleGlobalSwitchAccount()}
        onSignOut={() => void handleGlobalSignOut()}
      />

      <AnimatePresence mode="wait">
        {showRoleChooser && firebaseUser ? (
          <GlossyViewTransition key="view-role-chooser">
            <RoleSelectorScreen
              firebaseUser={firebaseUser}
              userProfile={userProfile}
              sellerStore={sellerStore}
              canAccessAdmin={isAdmin}
              currentRole={sessionRole}
              canDismiss={sessionRole !== null}
              onSelectRole={handleSelectRole}
              onDismiss={() => setRolePickerOpen(false)}
              onSwitchAccount={handleGlobalSwitchAccount}
              onSignOut={handleGlobalSignOut}
            />
          </GlossyViewTransition>
        ) : (
          <>
            {userRole === 'admin' && firebaseUser && (
              <GlossyViewTransition key="view-admin">
                <AdminDashboard
                  firebaseUser={firebaseUser}
                  allUsers={allUsers}
                  allSellers={allSellers}
                  allProducts={allProducts}
                  allOrders={allOrders}
                  allPayouts={allPayouts}
                  employees={employees}
                  financeLedger={financeLedger}
                  onOpenRolePicker={handleOpenRolePicker}
                  onSwitchAccount={handleGlobalSwitchAccount}
                  onSignOut={handleGlobalSignOut}
                  onNotify={showToast}
                />
              </GlossyViewTransition>
            )}

            {userRole === 'seller' && (
              <GlossyViewTransition key="view-seller">
                <SellerDashboard
                  firebaseUser={firebaseUser}
                  sellerStore={sellerStore}
                  payoutAccount={payoutAccount}
                  sellerProducts={sellerProducts}
                  sellerOrders={sellerOrders}
                  sellerPayouts={sellerPayouts}
                  onOpenSellerOnboarding={() => openAuthForMode('seller')}
                  onOpenRolePicker={handleOpenRolePicker}
                  onSwitchAccount={handleGlobalSwitchAccount}
                  onSignOut={handleGlobalSignOut}
                  onNotify={showToast}
                />
              </GlossyViewTransition>
            )}

            {userRole === 'buyer' && activeView === 'shop' && (
              <GlossyViewTransition key="view-shop">
                <BuyerStorefront
                  products={liveProducts}
                  loadingProducts={loadingProducts}
                  activeCategory={activeCategory}
                  wishlist={wishlistItems}
                  userProfile={userProfile}
                  isSignedIn={Boolean(firebaseUser)}
                  onCategoryChange={setActiveCategory}
                  onSelectProduct={setSelectedProduct}
                  onQuickAdd={handleAddToBag}
                  onToggleWishlist={handleToggleWishlist}
                  onOpenWishlist={() => {
                    if (!firebaseUser) {
                      openAuthForMode('buyer');
                    } else {
                      setWishlistOpen(true);
                    }
                  }}
                  onOpenAccount={() => {
                    if (!firebaseUser) {
                      openAuthForMode('buyer');
                    } else {
                      setActiveView('orders');
                    }
                  }}
                />
              </GlossyViewTransition>
            )}

            {userRole === 'buyer' && activeView === 'orders' && (
              <GlossyViewTransition key="view-orders">
                <BuyerAccountView
                  firebaseUser={firebaseUser}
                  userProfile={userProfile}
                  orders={buyerOrders}
                  onOpenAuth={() => openAuthForMode('buyer')}
                  onOpenRolePicker={handleOpenRolePicker}
                  onSwitchAccount={handleGlobalSwitchAccount}
                  onSignOut={handleGlobalSignOut}
                  onNotify={showToast}
                />
              </GlossyViewTransition>
            )}
          </>
        )}
      </AnimatePresence>

      {!showRoleChooser && (
        <MobileBottomNav
          userRole={userRole}
          activeView={activeView}
          bagCount={bagCount}
          isSignedIn={Boolean(firebaseUser)}
          onNavigateView={(view) => {
            if (userRole === 'buyer' && (view === 'shop' || view === 'orders')) {
              setActiveView(view);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          onOpenBag={() => setCartOpen(true)}
          onOpenAuth={() => openAuthForMode('buyer')}
        />
      )}

      {!showRoleChooser && userRole === 'buyer' && (
        <>
          <ProductDetailModal
            product={selectedProduct}
            isWishlisted={
              selectedProduct
                ? wishlistItems.some((w) => w.productId === selectedProduct.productId)
                : false
            }
            onClose={() => setSelectedProduct(null)}
            onAddToBag={handleAddToBag}
            onBuyNow={handleBuyNow}
            onToggleWishlist={handleToggleWishlist}
          />

          <CartDrawer
            isOpen={cartOpen}
            userId={uid}
            userProfile={userProfile}
            cartItems={cartItems}
            productsById={productsById}
            onClose={() => setCartOpen(false)}
            onViewOrders={() => setActiveView('orders')}
          />

          <WishlistDrawer
            isOpen={wishlistOpen}
            wishlist={wishlistItems}
            productsById={productsById}
            onClose={() => setWishlistOpen(false)}
            onMoveToBag={async (prod) => {
              await handleAddToBag(prod, getFirstInStockSize(prod));
              setWishlistOpen(false);
              setCartOpen(true);
            }}
            onRemove={handleToggleWishlist}
          />
        </>
      )}

      <AuthModal
        isOpen={authModalOpen}
        firebaseUser={firebaseUser}
        userProfile={userProfile}
        sellerStore={sellerStore}
        defaultMode={authDefaultMode}
        onClose={() => setAuthModalOpen(false)}
        onSignedIn={handleAfterGoogleSignIn}
        onSuccess={(role) => {
          handleSelectRole(role);
        }}
      />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-18 md:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 sm:max-w-sm glass-dark text-white px-5 py-3.5 text-xs sm:text-sm shadow-2xl border border-white/15"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DivineFashionsApp />
    </ErrorBoundary>
  );
}
