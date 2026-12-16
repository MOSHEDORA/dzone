import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Store,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatAuthError, signInWithGoogle, signOutAccount } from '../lib/firebase';
import { upsertVendorLocation } from '../lib/geoDispatchClient';
import { fetchMyVendorKyc, readFileAsBase64, submitVendorKyc } from '../lib/kycClient';
import {
  ensureUserProfileExists,
  saveSellerPayoutAccount,
  saveSellerStore,
  saveUserProfile,
} from '../lib/storeService';
import { MAJOR_INDIAN_CITIES } from '../lib/suggestionCatalog';
import { AutocompleteInput } from './AutocompleteInput';
import {
  getSellerRegisteredCategories,
  VALID_CATEGORIES,
  VALID_CATEGORY_FOCUSES,
  VALID_KYC_PROOF_TYPES,
  type AccountMode,
  type KycProofType,
  type ProductCategory,
  type SellerCategoryFocus,
  type SellerStore,
  type SettlementCycle,
  type UserProfile,
  type UserRole,
  type VendorKycRecord,
} from '../types';

interface AuthModalProps {
  isOpen: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  sellerStore: SellerStore | null;
  defaultMode?: AccountMode;
  onClose: () => void;
  onSignedIn: (user: User) => void;
  onSuccess: (role: UserRole) => void;
}

export function AuthModal({
  isOpen,
  firebaseUser,
  userProfile,
  sellerStore,
  defaultMode = 'buyer',
  onClose,
  onSignedIn,
  onSuccess,
}: AuthModalProps) {
  const [accountMode, setAccountMode] = useState<AccountMode>(defaultMode);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Buyer profile fields (real user data only)
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');

  // Seller store fields (real user data only — shop city can differ from personal city/GPS)
  const [storeName, setStoreName] = useState('');
  const [storeCity, setStoreCity] = useState('');
  const [storeArea, setStoreArea] = useState('');
  const [storePostalCode, setStorePostalCode] = useState('');
  const [tagline, setTagline] = useState('');
  const [categoryFocus, setCategoryFocus] = useState<SellerCategoryFocus>(
    'Multi-Category Superstore'
  );
  const [categoryFocusInput, setCategoryFocusInput] = useState<string>(
    'Multi-Category Superstore'
  );
  const [selectedCategories, setSelectedCategories] = useState<ProductCategory[]>([
    'Apparel & Fashion',
  ]);
  const [bankName, setBankName] = useState('');
  const [accountLast4, setAccountLast4] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [settlementCycle, setSettlementCycle] = useState<SettlementCycle>('T+2 Days');

  // Mandatory Seller Government Proof (KYC) fields
  const [existingSellerKyc, setExistingSellerKyc] = useState<VendorKycRecord | null>(null);
  const [loadingExistingKyc, setLoadingExistingKyc] = useState(false);
  const [kycProofType, setKycProofType] = useState<KycProofType>('PAN Card');
  const [kycProofNumber, setKycProofNumber] = useState('');
  const [kycFile, setKycFile] = useState<File | null>(null);

  useEffect(() => {
    setAccountMode(defaultMode);
  }, [defaultMode, isOpen]);

  useEffect(() => {
    if (firebaseUser && isOpen) {
      setLoadingExistingKyc(true);
      void fetchMyVendorKyc(firebaseUser.uid)
        .then((res) => setExistingSellerKyc(res.seller))
        .catch(() => {})
        .finally(() => setLoadingExistingKyc(false));
    }
    if (firebaseUser) {
      setDisplayName(userProfile?.displayName || firebaseUser.displayName || '');
      setPhone(userProfile?.phone || '');
      setAddressLine(userProfile?.addressLine || '');
      setCity(userProfile?.city || '');
      setPostalCode(userProfile?.postalCode || '');
    }
    if (sellerStore) {
      setStoreName(sellerStore.storeName);
      setStoreCity(sellerStore.city || userProfile?.city || '');
      setStoreArea('');
      setStorePostalCode(userProfile?.postalCode || '');
      setTagline(sellerStore.tagline);
      setCategoryFocus(sellerStore.categoryFocus);
      setCategoryFocusInput(sellerStore.categoryFocus);
      const existingCats = getSellerRegisteredCategories(sellerStore);
      setSelectedCategories(existingCats.length > 0 ? existingCats : ['Apparel & Fashion']);
    } else {
      setStoreName('');
      setStoreCity(userProfile?.city || '');
      setStoreArea('');
      setStorePostalCode(userProfile?.postalCode || '');
      setTagline('');
      setCategoryFocus('Multi-Category Superstore');
      setCategoryFocusInput('Multi-Category Superstore');
      setSelectedCategories(['Apparel & Fashion']);
    }
  }, [firebaseUser, userProfile, sellerStore, isOpen]);

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const credential = await signInWithGoogle();
      void ensureUserProfileExists(credential.user, 'buyer').catch(() => {});
      onSignedIn(credential.user);
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await signOutAccount();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setErrorMsg('');

    if (!displayName.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (accountMode === 'seller') {
      if (storeName.trim().length < 2) {
        setErrorMsg('Please enter your Seller Store Name (at least 2 characters).');
        return;
      }
      const effectiveShopCity = storeCity.trim() || city.trim();
      if (effectiveShopCity.length < 2) {
        setErrorMsg('Please enter your Shop City (e.g. Rajahmundry, Kakinada, Hyderabad).');
        return;
      }
      const needsKyc = !existingSellerKyc || existingSellerKyc.status === 'rejected';
      if (needsKyc) {
        if (kycProofNumber.replace(/[^a-zA-Z0-9]/g, '').length < 6) {
          setErrorMsg(
            'Government Proof is required for Sellers. Please enter a valid Government ID number (PAN, Aadhaar, GST/Udyam, or Passport).'
          );
          return;
        }
        if (!kycFile) {
          setErrorMsg(
            'Please upload a clear photo or PDF of your Government ID Proof to register as a Seller.'
          );
          return;
        }
      }
    }

    const hasPartialBank = Boolean(bankName.trim() || accountLast4.trim() || ifscCode.trim());
    if (accountMode === 'seller' && hasPartialBank) {
      if (
        bankName.trim().length < 2 ||
        accountLast4.replace(/\D/g, '').length !== 4 ||
        ifscCode.trim().length < 4
      ) {
        setErrorMsg(
          'To add bank details now, please fill Bank Name, last 4 account digits, and IFSC code — or leave them blank and configure later in Accounts & Payouts.'
        );
        return;
      }
    }

    const resolvedEmail =
      firebaseUser.email ||
      firebaseUser.providerData?.find((p) => p?.email)?.email ||
      userProfile?.email ||
      `member-${firebaseUser.uid.slice(0, 8)}@dzone.in`;

    setBusy(true);
    try {
      await saveUserProfile({
        uid: firebaseUser.uid,
        displayName,
        email: resolvedEmail,
        phone,
        addressLine,
        city,
        postalCode,
        accountMode,
        isNew: !userProfile,
      });

      if (accountMode === 'seller') {
        const isNewStore = !sellerStore;
        const resolvedCats: ProductCategory[] =
          selectedCategories.length > 0 ? selectedCategories : ['Apparel & Fashion'];
        const resolvedFocus: SellerCategoryFocus =
          resolvedCats.length === 1 ? resolvedCats[0] : 'Multi-Category Superstore';
        const resolvedStoreCity = storeCity.trim() || city.trim();
        const resolvedStorePin = storePostalCode.trim() || postalCode.trim();
        await saveSellerStore({
          sellerId: firebaseUser.uid,
          storeName,
          tagline,
          categoryFocus: resolvedFocus,
          registeredCategories: resolvedCats,
          city: resolvedStoreCity,
          gstVerified: gstNumber.trim().length >= 10,
          isNew: isNewStore,
        });

        // Register shop location from explicitly entered Shop City / Area / PIN (not current device GPS)
        void upsertVendorLocation({
          vendorType: 'seller',
          businessName: storeName.trim(),
          ownerName: displayName.trim() || storeName.trim(),
          categories: resolvedCats,
          city: resolvedStoreCity,
          areaName: storeArea.trim(),
          postalCode: resolvedStorePin,
          hasCoords: false,
          isOnline: existingSellerKyc?.status === 'verified',
        }).catch(() => {});

        if (hasPartialBank) {
          await saveSellerPayoutAccount({
            sellerId: firebaseUser.uid,
            beneficiaryName: displayName,
            bankName,
            accountLast4,
            ifscCode,
            upiId,
            gstNumber,
            settlementCycle,
            isNew: isNewStore,
          });
        }

        if (kycFile && kycProofNumber.trim().length >= 6) {
          const base64Data = await readFileAsBase64(kycFile);
          const savedKyc = await submitVendorKyc({
            vendorRole: 'seller',
            businessName: storeName.trim(),
            legalName: displayName.trim(),
            proofType: kycProofType,
            proofNumber: kycProofNumber.trim(),
            secondaryProofType: gstNumber.trim().length >= 10 ? 'GST / Udyam Registration' : '',
            secondaryProofNumber: gstNumber.trim(),
            fileName: kycFile.name,
            mimeType: kycFile.type,
            base64Data,
          });
          setExistingSellerKyc(savedKyc);
        }
      }

      onSuccess(accountMode);
      onClose();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#171514]/55 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 34, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-xl max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto glass-panel border-t sm:border border-[#E2DCD2] rounded-t-2xl sm:rounded-none shadow-2xl p-5 sm:p-8 safe-bottom"
          >
            {/* Mobile grab indicator */}
            <div className="sm:hidden flex justify-center mb-3">
              <div className="w-10 h-1 bg-[#D6CFC4] rounded-full" />
            </div>

            <div className="flex items-start justify-between gap-4 mb-5 sm:mb-6">
              <div>
                <p className="text-xs font-medium tracking-[0.12em] uppercase text-[#9E1B32] mb-1">
                  D-Zone Account
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold text-[#171514] leading-tight">
                  {!firebaseUser
                    ? 'Sign in or create your account'
                    : userProfile
                      ? 'Account & Store Registration'
                      : 'Complete your registration'}
                </h2>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                aria-label="Close modal"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#57524C] hover:text-[#171514] hover:bg-[#EFECE6] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </motion.button>
            </div>

            {errorMsg && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-5 p-3.5 bg-[#9E1B32]/8 border border-[#9E1B32]/25 text-xs text-[#881327] leading-relaxed"
              >
                {errorMsg}
              </motion.div>
            )}

            <AnimatePresence mode="wait">
              {!firebaseUser ? (
                <motion.div
                  key="auth-signin"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-5 sm:space-y-6"
                >
                  <p className="text-sm text-[#57524C] leading-relaxed">
                    Sign in securely with Google. Right after sign-in, choose whether to enter
                    D-Zone as a <span className="font-medium text-[#171514]">Buyer</span>,{' '}
                    <span className="font-medium text-[#171514]">Seller</span>, or{' '}
                    <span className="font-medium text-[#171514]">Admin</span> (for authorized admin
                    accounts)—even when using the same Google account.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-4 border border-[#E7E3DC] bg-[#FAF9F7]">
                      <UserIcon className="w-4 h-4 text-[#9E1B32] mb-2" />
                      <div className="text-sm font-semibold text-[#171514]">Buyer Storefront</div>
                      <p className="text-xs text-[#6A625A] mt-0.5">
                        Shop all 12 departments, sync bag &amp; wishlist, and track live orders.
                      </p>
                    </div>

                    <div className="p-4 border border-[#E7E3DC] bg-[#FAF9F7]">
                      <Store className="w-4 h-4 text-[#9E1B32] mb-2" />
                      <div className="text-sm font-semibold text-[#171514]">
                        Seller Hub &amp; Admin
                      </div>
                      <p className="text-xs text-[#6A625A] mt-0.5">
                        Manage inventory, payouts, or open the Admin Console with one account.
                      </p>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    disabled={busy}
                    onClick={() => void handleGoogleSignIn()}
                    className="gloss-btn w-full min-h-[48px] px-6 bg-[#171514] hover:bg-[#9E1B32] text-white text-sm font-medium flex items-center justify-center gap-3 disabled:opacity-60 cursor-pointer"
                  >
                    <span>
                      {busy ? 'Signing in with Google...' : 'Continue with Google'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </motion.button>

                  <div className="flex items-center gap-2 text-xs text-[#6A625A] pt-2 border-t border-[#EAE5DD]">
                    <ShieldCheck className="w-4 h-4 text-[#9E1B32] shrink-0" />
                    <span>
                      Verified Google authentication · Choose your workspace immediately after
                      sign-in.
                    </span>
                  </div>
                </motion.div>
              ) : (
                <motion.form
                  key="auth-register"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  onSubmit={handleCompleteRegistration}
                  className="space-y-5"
                >
                  {/* Current Signed-In Account Bar with Switch Account & Sign Out */}
                  <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-[0.08em] text-[#6A625A]">
                        Signed In Google Account
                      </p>
                      <p className="text-xs font-medium text-[#171514] truncate">
                        {firebaseUser.email || firebaseUser.displayName || 'Authenticated Account'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleGoogleSignIn()}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-medium bg-white border border-[#DCD5CA] text-[#171514] hover:border-[#171514] transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Switch Account</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSignOut()}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-[#57524C] hover:text-[#9E1B32] border border-[#E7E3DC] bg-white transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 p-1 bg-[#EFECE6] gap-1">
                    {(['buyer', 'seller'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setAccountMode(mode)}
                        className={`relative min-h-[42px] text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                          accountMode === mode
                            ? 'text-[#171514]'
                            : 'text-[#6A625A] hover:text-[#171514]'
                        }`}
                      >
                        {accountMode === mode && (
                          <motion.span
                            layoutId="auth-role-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 bg-white shadow-sm"
                          />
                        )}
                        <span className="relative z-10">
                          {mode === 'buyer' ? 'Buyer Profile' : 'Buyer + Seller Store'}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                        placeholder="Enter your full name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                        Mobile Number
                      </label>
                      <input
                        type="tel"
                        maxLength={24}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                        placeholder="Enter mobile number"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                      Delivery / Pickup Address
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={addressLine}
                      onChange={(e) => setAddressLine(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                      placeholder="House / Studio No., Street, Area"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                        City{accountMode === 'seller' ? ' *' : ''}
                      </label>
                      <AutocompleteInput
                        required={false}
                        minLength={undefined}
                        maxLength={80}
                        value={city}
                        onChange={setCity}
                        suggestions={MAJOR_INDIAN_CITIES.map((c) => ({
                          value: c,
                          label: c,
                          group: 'City',
                        }))}
                        showDropdownChevron
                        className="w-full min-h-[44px] px-3.5 py-2.5 pr-9 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                        placeholder="Type city (e.g. Bengaluru, Mumbai, Hyderabad)"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                        PIN / Postal Code
                      </label>
                      <input
                        type="text"
                        maxLength={16}
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                        placeholder="Enter PIN code"
                      />
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {accountMode === 'seller' && (
                      <motion.div
                        key="seller-fields"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="pt-4 border-t border-[#E7E3DC] space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#171514]">
                            Seller Storefront &amp; Settlement Account
                          </h3>
                          <span className="text-xs text-[#6A625A]">Bank fields optional now</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                              Store Name *
                            </label>
                            <input
                              type="text"
                              required
                              minLength={2}
                              maxLength={80}
                              value={storeName}
                              onChange={(e) => setStoreName(e.target.value)}
                              className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                              placeholder="Enter your store name"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                              Primary Department
                            </label>
                            <AutocompleteInput
                              value={categoryFocusInput}
                              onChange={(val) => {
                                setCategoryFocusInput(val);
                                const exact = VALID_CATEGORIES.find(
                                  (c) => c.toLowerCase() === val.trim().toLowerCase()
                                );
                                if (exact) {
                                  setSelectedCategories((prev) =>
                                    prev.includes(exact) ? prev : [...prev, exact]
                                  );
                                  setCategoryFocus(exact);
                                }
                              }}
                              onSelectOption={(opt) => {
                                const exact = VALID_CATEGORIES.find((c) => c === opt.value);
                                if (exact) {
                                  setSelectedCategories((prev) =>
                                    prev.includes(exact) ? prev : [...prev, exact]
                                  );
                                  setCategoryFocus(exact);
                                  setCategoryFocusInput('');
                                }
                              }}
                              suggestions={VALID_CATEGORIES.map((cat) => ({
                                value: cat,
                                label: cat,
                                meta: selectedCategories.includes(cat) ? 'Selected' : 'Add category',
                                group: 'Department',
                              }))}
                              showDropdownChevron
                              placeholder="Type to add categories..."
                              className="w-full min-h-[44px] px-3.5 py-2.5 pr-9 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Registered Selling Categories ({selectedCategories.length} selected — tap to add or remove)
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {VALID_CATEGORIES.map((cat) => {
                              const active = selectedCategories.includes(cat);
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => {
                                    setSelectedCategories((prev) => {
                                      if (prev.includes(cat)) {
                                        return prev.length > 1
                                          ? prev.filter((c) => c !== cat)
                                          : prev;
                                      }
                                      return [...prev, cat];
                                    });
                                  }}
                                  className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#171514] text-white border-[#171514]'
                                      : 'bg-white text-[#4A453F] border-[#DCD5CA] hover:border-[#171514]'
                                  }`}
                                >
                                  {active ? '✓ ' : '+ '}
                                  {cat}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="bg-[#FAF9F7] border border-[#E7E3DC] p-3.5 space-y-3">
                          <div>
                            <p className="text-xs font-semibold text-[#171514]">
                              Shop Location (Any City / Area — GPS not required)
                            </p>
                            <p className="text-[11px] text-[#6A625A] mt-0.5">
                              You can register your shop in any city (e.g., live in Kakinada and
                              register your shop in Rajahmundry).
                            </p>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                                Shop City *
                              </label>
                              <AutocompleteInput
                                required={accountMode === 'seller'}
                                minLength={2}
                                maxLength={80}
                                value={storeCity}
                                onChange={setStoreCity}
                                suggestions={MAJOR_INDIAN_CITIES.map((c) => ({
                                  value: c,
                                  label: c,
                                  group: 'City',
                                }))}
                                showDropdownChevron
                                className="w-full min-h-[42px] px-3 py-2 pr-8 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                                placeholder="e.g. Rajahmundry, Kakinada"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                                Shop Area / Locality
                              </label>
                              <input
                                type="text"
                                maxLength={80}
                                value={storeArea}
                                onChange={(e) => setStoreArea(e.target.value)}
                                placeholder="e.g. Danavaipeta, Main Road"
                                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-[#4A453F] mb-1">
                                Shop PIN Code
                              </label>
                              <input
                                type="text"
                                maxLength={16}
                                value={storePostalCode}
                                onChange={(e) => setStorePostalCode(e.target.value)}
                                placeholder="e.g. 533101"
                                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                              />
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                            Store Tagline
                          </label>
                          <input
                            type="text"
                            maxLength={160}
                            value={tagline}
                            onChange={(e) => setTagline(e.target.value)}
                            className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                            placeholder="Short description of your store or products"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                              Bank Name
                            </label>
                            <input
                              type="text"
                              maxLength={80}
                              value={bankName}
                              onChange={(e) => setBankName(e.target.value)}
                              placeholder="Bank name"
                              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                              Acct Last 4 Digits
                            </label>
                            <input
                              type="text"
                              maxLength={4}
                              value={accountLast4}
                              onChange={(e) => setAccountLast4(e.target.value.replace(/\D/g, ''))}
                              placeholder="0000"
                              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                              IFSC Code
                            </label>
                            <input
                              type="text"
                              maxLength={16}
                              value={ifscCode}
                              onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                              placeholder="IFSC code"
                              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                              UPI ID
                            </label>
                            <input
                              type="text"
                              maxLength={80}
                              value={upiId}
                              onChange={(e) => setUpiId(e.target.value)}
                              placeholder="name@bank"
                              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                              GSTIN
                            </label>
                            <input
                              type="text"
                              maxLength={20}
                              value={gstNumber}
                              onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                              placeholder="Optional GSTIN"
                              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#4A453F] mb-1.5">
                              Payout Cycle
                            </label>
                            <select
                              value={settlementCycle}
                              onChange={(e) =>
                                setSettlementCycle(e.target.value as SettlementCycle)
                              }
                              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                            >
                              <option value="Instant">Instant</option>
                              <option value="T+2 Days">T+2 Days</option>
                              <option value="Weekly">Weekly</option>
                            </select>
                          </div>
                        </div>

                        {/* Mandatory Seller Government Proof (KYC) */}
                        <div className="pt-4 border-t border-[#E7E3DC] space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <ShieldCheck className="w-4 h-4 text-[#9E1B32]" />
                              <h4 className="text-xs font-semibold uppercase tracking-[0.1em] text-[#9E1B32]">
                                Mandatory Government Proof (Seller KYC)
                              </h4>
                            </div>
                            {existingSellerKyc && existingSellerKyc.status !== 'rejected' && (
                              <span className="text-[11px] font-medium text-emerald-700">
                                Submitted ({existingSellerKyc.proofType})
                              </span>
                            )}
                          </div>

                          {loadingExistingKyc && !existingSellerKyc ? (
                            <p className="text-xs text-[#57524C] bg-[#FAF9F7] border border-[#E7E3DC] p-3">
                              Checking your existing Government Proof (KYC) verification status...
                            </p>
                          ) : existingSellerKyc && existingSellerKyc.status !== 'rejected' ? (
                            <p className="text-xs text-[#57524C] bg-[#FAF9F7] border border-[#E7E3DC] p-3">
                              Government Proof already on file:{' '}
                              <strong className="text-[#171514]">
                                {existingSellerKyc.proofType} ({existingSellerKyc.proofNumberMasked})
                              </strong>
                              . You can update it anytime in Seller Settings.
                            </p>
                          ) : (
                            <div className="space-y-3 bg-[#FAF9F7] border border-[#E7E3DC] p-3.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-medium text-[#4A453F] mb-1">
                                    Government ID Type *
                                  </label>
                                  <select
                                    value={kycProofType}
                                    onChange={(e) => setKycProofType(e.target.value as KycProofType)}
                                    className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                                  >
                                    {VALID_KYC_PROOF_TYPES.map((t) => (
                                      <option key={t} value={t}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-[#4A453F] mb-1">
                                    Government ID Number *
                                  </label>
                                  <input
                                    type="text"
                                    required={accountMode === 'seller'}
                                    minLength={6}
                                    maxLength={40}
                                    value={kycProofNumber}
                                    onChange={(e) => setKycProofNumber(e.target.value.toUpperCase())}
                                    placeholder="PAN / Aadhaar / GST / Licence No."
                                    className="w-full min-h-[40px] px-3 py-2 text-xs font-mono bg-white border border-[#DCD5CA] focus:border-[#171514] focus:outline-none"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-[#4A453F] mb-1">
                                  Upload Government ID Photo / PDF * (JPG, PNG, WEBP, PDF · max 6 MB)
                                </label>
                                <input
                                  type="file"
                                  required={accountMode === 'seller'}
                                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                                  onChange={(e) => setKycFile(e.target.files?.[0] || null)}
                                  className="w-full text-xs text-[#4A453F] file:mr-3 file:py-2 file:px-3 file:border file:border-[#171514] file:bg-white file:text-xs file:font-medium file:text-[#171514] hover:file:bg-[#171514] hover:file:text-white cursor-pointer"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-3 border-t border-[#EAE5DD]">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] px-4 py-2.5 text-sm text-[#57524C] hover:text-[#171514] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.98 }}
                      disabled={busy}
                      className="gloss-btn min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {busy
                          ? 'Submitting...'
                          : accountMode === 'seller'
                            ? existingSellerKyc?.status === 'verified'
                              ? 'Save & Open D-Zone Seller Hub'
                              : 'Submit Seller Details for Admin Approval'
                            : 'Save Buyer Profile'}
                      </span>
                    </motion.button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
