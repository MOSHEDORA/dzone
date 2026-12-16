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
import {
  BellRing,
  Bike,
  Briefcase,
  ClipboardList,
  Clock,
  Heart,
  HeartPulse,
  LifeBuoy,
  Package,
  Search,
  Settings,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { BuyerAccountView } from './components/BuyerAccountView';
import { BuyerStorefront } from './components/BuyerStorefront';
import { CartDrawer } from './components/CartDrawer';
import { CustomerSupportView } from './components/CustomerSupportView';
import { EmployeePortal } from './components/EmployeePortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlossyViewTransition } from './components/GlossySurface';
import { Navbar } from './components/Navbar';
import { OrderByAttachmentModal } from './components/OrderByAttachmentModal';
import { ProductDetailModal } from './components/ProductDetailModal';
import { RoleSelectorScreen } from './components/RoleSelectorScreen';
import { RoleSidebarLayout, type RoleSidebarSection } from './components/RoleSidebarLayout';
import { SellerDashboard } from './components/SellerDashboard';
import { ServiceBuyerView, type ServiceBuyerSection } from './components/ServiceBuyerView';
import {
  ServiceSupplierDashboard,
  type SupplierTab,
} from './components/ServiceSupplierDashboard';
import { PortalAccessDeniedModal, SiteFooter } from './components/SiteFooter';
import { VendorRapidoAlertOverlay } from './components/VendorRapidoAlertOverlay';
import { OptionsMenuDrawer } from './components/OptionsMenuDrawer';
import { WishlistDrawer } from './components/WishlistDrawer';
import { appConfig } from './config/appConfig';
import {
  fetchMyAccess,
  logUserTrainingSignal,
  type SyncedEmployeeRecord,
} from './lib/pyModelClient';
import {
  auth,
  db,
  formatAuthError,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutAccount,
} from './lib/firebase';
import { subscribeVendorKycByRole } from './lib/kycClient';
import {
  clearPersistedNavSession,
  readPersistedNavSession,
  writePersistedNavSession,
} from './lib/sessionState';
import {
  dispatchBrowserAlertNotification,
  playServiceAlertChime,
} from './lib/serviceEngine';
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
  type ServiceAlert,
  type ServiceBooking,
  type ServiceOffering,
  type ServiceProviderProfile,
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

function defaultViewForRole(role: UserRole): AppView {
  if (role === 'admin') return 'admin';
  if (role === 'employee') return 'employee';
  if (role === 'seller') return 'seller';
  if (role === 'service_supplier') return 'service_supplier';
  if (role === 'service_buyer') return 'services';
  return 'shop';
}

function isViewCompatibleWithRole(role: UserRole, view: AppView): boolean {
  if (view === 'support') return role !== 'admin' && role !== 'employee';
  if (role === 'admin') return view === 'admin';
  if (role === 'employee') return view === 'employee';
  if (role === 'seller') return view === 'seller';
  if (role === 'service_supplier') return view === 'service_supplier';
  if (role === 'service_buyer') return view === 'services';
  return view === 'shop' || view === 'orders';
}

function DivineFashionsApp() {
  const initialSavedRef = useRef<ReturnType<typeof readPersistedNavSession> | undefined>(undefined);
  if (initialSavedRef.current === undefined) {
    initialSavedRef.current = readPersistedNavSession();
  }
  const initialSaved = initialSavedRef.current;

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [accessChecked, setAccessChecked] = useState(false);
  const [restoringSession, setRestoringSession] = useState<boolean>(() =>
    Boolean(initialSaved && initialSaved.uid !== null && initialSaved.sessionRole !== null)
  );
  const [sessionRole, setSessionRole] = useState<UserRole | null>(
    () => initialSaved?.sessionRole ?? 'buyer'
  );
  const [rolePickerOpen, setRolePickerOpen] = useState<boolean>(
    () => Boolean(initialSaved?.rolePickerOpen)
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [optionsDrawerOpen, setOptionsDrawerOpen] = useState(false);
  const [serviceBuyerSection, setServiceBuyerSection] = useState<ServiceBuyerSection>(
    () => initialSaved?.serviceBuyerSection ?? 'find'
  );
  const [supplierTab, setSupplierTab] = useState<SupplierTab>(
    () => initialSaved?.supplierTab ?? 'alerts'
  );
  const pendingRoleAfterAuthRef = useRef<UserRole | null>(null);
  const pendingResumeAttachmentModalRef = useRef<boolean>(false);
  const resumedAttachmentAtRef = useRef<number>(0);

  const [activeView, setActiveView] = useState<AppView>(() => initialSaved?.activeView ?? 'shop');
  const [activeCategory, setActiveCategory] = useState<'All' | ProductCategory>(
    () => initialSaved?.activeCategory ?? 'All'
  );
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authDefaultMode, setAuthDefaultMode] = useState<AccountMode>('buyer');
  const [attachmentModalOpen, setAttachmentModalOpen] = useState(false);
  const [attachmentModalDesk, setAttachmentModalDesk] = useState<'medicines' | 'kirana'>(
    'medicines'
  );
  const [supportRefreshKey, setSupportRefreshKey] = useState(0);
  const [deniedPortal, setDeniedPortal] = useState<'admin' | 'employee' | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Real synced Firestore state (Shop & Seller)
  const [liveProducts, setLiveProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [sellerStore, setSellerStore] = useState<SellerStore | null>(null);
  const [sellerStoreLoaded, setSellerStoreLoaded] = useState(false);
  const [payoutAccount, setPayoutAccount] = useState<SellerPayoutAccount | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<Order[]>([]);
  const [sellerProducts, setSellerProducts] = useState<Product[]>([]);
  const [sellerOrders, setSellerOrders] = useState<Order[]>([]);
  const [sellerPayouts, setSellerPayouts] = useState<Payout[]>([]);

  // Real synced Firestore state (Home Services: Buyer & Supplier)
  const [serviceProvider, setServiceProvider] = useState<ServiceProviderProfile | null>(null);
  const [serviceProviderLoaded, setServiceProviderLoaded] = useState(false);
  const [onlineServiceProviders, setOnlineServiceProviders] = useState<ServiceProviderProfile[]>([]);
  const [liveServiceOfferings, setLiveServiceOfferings] = useState<ServiceOffering[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [supplierServiceOfferings, setSupplierServiceOfferings] = useState<ServiceOffering[]>([]);
  const [buyerServiceBookings, setBuyerServiceBookings] = useState<ServiceBooking[]>([]);
  const [assignedServiceBookings, setAssignedServiceBookings] = useState<ServiceBooking[]>([]);
  const [incomingServiceAlerts, setIncomingServiceAlerts] = useState<ServiceAlert[]>([]);
  const [alertSoundEnabled, setAlertSoundEnabled] = useState(true);
  const [liveAlertBanner, setLiveAlertBanner] = useState<ServiceAlert | null>(null);
  const [sellerApproved, setSellerApproved] = useState(false);
  const [serviceSupplierApproved, setServiceSupplierApproved] = useState(false);

  // Admin-only live Firestore state
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allSellers, setAllSellers] = useState<SellerStore[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [allPayouts, setAllPayouts] = useState<Payout[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [financeLedger, setFinanceLedger] = useState<FinanceEntry[]>([]);

  // Verified server-side Admin & Employee RBAC state
  const [serverIsAdmin, setServerIsAdmin] = useState(false);
  const [serverIsEmployee, setServerIsEmployee] = useState(false);
  const [employeeRecord, setEmployeeRecord] = useState<SyncedEmployeeRecord | null>(null);
  const [adminEmails, setAdminEmails] = useState<string[]>([...appConfig.access.adminEmails]);

  const purgedDocsRef = useRef<Set<string>>(new Set());
  const ensuringProfileUidRef = useRef<string | null>(null);
  const alertsInitializedRef = useRef(false);
  const alertSoundRef = useRef(true);
  const pendingStaffPortalRef = useRef<'admin' | 'employee' | null>(null);
  alertSoundRef.current = alertSoundEnabled;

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
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Warm up both the Node.js Express backend and Python backend immediately on app start
  useEffect(() => {
    void Promise.allSettled([
      fetch('/api/health', { method: 'GET', headers: { Accept: 'application/json' } }),
      fetch('/api/catalog/health', { method: 'GET', headers: { Accept: 'application/json' } }),
    ]);
  }, []);

  useEffect(() => {
    if (!liveAlertBanner) return;
    const timer = window.setTimeout(() => setLiveAlertBanner(null), 9000);
    return () => window.clearTimeout(timer);
  }, [liveAlertBanner]);

  // Role Resolution (strictly blocks normal customers & sellers from Admin and Employee portals)
  const isAdmin = Boolean(firebaseUser && (isAdminEmail(firebaseUser.email) || serverIsAdmin));
  const isEmployee = Boolean(firebaseUser && (isAdmin || serverIsEmployee));

  // Direct URL guard: if an unauthorized user visits /admin or /employee directly, deny entry cleanly
  useEffect(() => {
    if (!authReady) return;
    const path = `${window.location.pathname}${window.location.hash}`.toLowerCase();
    if (path.includes('admin') && !isAdmin) {
      setDeniedPortal('admin');
    } else if (path.includes('employee') && !isEmployee) {
      setDeniedPortal('employee');
    }
  }, [authReady, isAdmin, isEmployee]);
  const awaitingStaffAccess = Boolean(
    firebaseUser &&
      !accessChecked &&
      ((sessionRole === 'admin' && !isAdmin) || (sessionRole === 'employee' && !isEmployee))
  );
  const isRestoringWorkspace = (!authReady && restoringSession) || awaitingStaffAccess;

  // Role-First Landing: show categorized Role Selector only when no active workspace is restored
  const showRoleChooser = !isRestoringWorkspace && (sessionRole === null || rolePickerOpen);
  const userRole: UserRole =
    sessionRole === 'admin' && isAdmin
      ? 'admin'
      : sessionRole === 'employee' && isEmployee
        ? 'employee'
        : sessionRole === 'seller' && firebaseUser
          ? 'seller'
          : sessionRole === 'service_supplier'
            ? 'service_supplier'
            : sessionRole === 'service_buyer'
              ? 'service_buyer'
              : 'buyer';

  const isMarketplaceUser =
    userRole !== 'seller' && userRole !== 'admin' && userRole !== 'employee';

  // Persist navigation location across refreshes until the session is deleted / signed out
  useEffect(() => {
    if (!authReady || isRestoringWorkspace) return;
    writePersistedNavSession({
      uid: firebaseUser?.uid ?? null,
      sessionRole,
      activeView,
      rolePickerOpen,
      activeCategory,
      serviceBuyerSection,
      supplierTab,
      updatedAt: Date.now(),
    });
  }, [
    authReady,
    isRestoringWorkspace,
    firebaseUser,
    sessionRole,
    activeView,
    rolePickerOpen,
    activeCategory,
    serviceBuyerSection,
    supplierTab,
  ]);

  // Enforce role-scoped view constraints (skip while restoring auth/staff access)
  useEffect(() => {
    if (isRestoringWorkspace || showRoleChooser) {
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
    } else if (userRole === 'employee') {
      if (activeView !== 'employee') setActiveView('employee');
      setCartOpen(false);
      setWishlistOpen(false);
      setSelectedProduct(null);
    } else if (userRole === 'seller') {
      if (activeView !== 'seller' && activeView !== 'support') setActiveView('seller');
      setCartOpen(false);
      setWishlistOpen(false);
      setSelectedProduct(null);
    } else {
      if (activeView === 'admin' || activeView === 'employee' || activeView === 'seller') {
        if (userRole === 'service_supplier') {
          setActiveView('service_supplier');
        } else if (userRole === 'service_buyer') {
          setActiveView('services');
        } else {
          setActiveView('shop');
        }
      }
    }
  }, [userRole, activeView, showRoleChooser, isRestoringWorkspace]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      setRestoringSession(false);

      if (!user) {
        const saved = readPersistedNavSession();
        // If this was a guest session (uid === null) on a guest-accessible role, stay right where they left!
        const keepGuestSession = Boolean(
          saved &&
            saved.uid === null &&
            (saved.sessionRole === 'buyer' || saved.sessionRole === 'service_buyer')
        );
        if (keepGuestSession && saved && saved.sessionRole) {
          const guestRole = saved.sessionRole;
          const guestView = isViewCompatibleWithRole(guestRole, saved.activeView)
            ? saved.activeView
            : defaultViewForRole(guestRole);
          setSessionRole(guestRole);
          setActiveView(guestView);
          setRolePickerOpen(saved.rolePickerOpen);
          setActiveCategory(saved.activeCategory);
          setServiceBuyerSection(saved.serviceBuyerSection);
        } else {
          // Signed-in session ended/deleted -> clear persisted nav & open immediately to Product Buyer
          if (saved && saved.uid !== null) {
            clearPersistedNavSession();
          }
          setSessionRole('buyer');
          setRolePickerOpen(false);
          setActiveView('shop');
        }
        setAccessChecked(true);
        setUserProfile(null);
        setProfileLoaded(false);
        setSellerStore(null);
        setSellerStoreLoaded(false);
        setServiceProvider(null);
        setServiceProviderLoaded(false);
        setPayoutAccount(null);
        setCartItems([]);
        setWishlistItems([]);
        setBuyerOrders([]);
        setSellerProducts([]);
        setSellerOrders([]);
        setSellerPayouts([]);
        setBuyerServiceBookings([]);
        setAssignedServiceBookings([]);
        setIncomingServiceAlerts([]);
        setSellerApproved(false);
        setServiceSupplierApproved(false);
        setSupplierServiceOfferings([]);
        setAllUsers([]);
        setAllSellers([]);
        setAllProducts([]);
        setAllOrders([]);
        setAllPayouts([]);
        setEmployees([]);
        setFinanceLedger([]);
        setServerIsAdmin(false);
        setServerIsEmployee(false);
        setEmployeeRecord(null);
        setAdminEmails([...appConfig.access.adminEmails]);
        alertsInitializedRef.current = false;
      } else {
        const primaryAdmin = isAdminEmail(user.email);
        let shouldResumeAttachment = pendingResumeAttachmentModalRef.current;
        if (!shouldResumeAttachment) {
          try {
            shouldResumeAttachment =
              window.sessionStorage.getItem('dzone_resume_attachment_after_auth') === '1';
          } catch {
            // Ignore storage errors
          }
        }
        const pendingRole = pendingRoleAfterAuthRef.current;
        const saved = readPersistedNavSession();

        if (shouldResumeAttachment) {
          pendingResumeAttachmentModalRef.current = false;
          pendingRoleAfterAuthRef.current = null;
          resumedAttachmentAtRef.current = Date.now();
          try {
            window.sessionStorage.removeItem('dzone_resume_attachment_after_auth');
          } catch {
            // Ignore storage errors
          }
          setSessionRole('buyer');
          setRolePickerOpen(false);
          setActiveView('shop');
          setAuthModalOpen(false);
          setAttachmentModalOpen(true);
          setAccessChecked(true);
        } else if (pendingRole && pendingRole !== 'admin' && pendingRole !== 'employee') {
          pendingRoleAfterAuthRef.current = null;
          setSessionRole(pendingRole);
          setRolePickerOpen(false);
          setActiveView(defaultViewForRole(pendingRole));
          setAccessChecked(true);
        } else if (saved && saved.uid === user.uid && saved.sessionRole) {
          // Restore the EXACT workspace, view, category, and sub-section where this user left off!
          const restoredRole = saved.sessionRole;
          const restoredView = isViewCompatibleWithRole(restoredRole, saved.activeView)
            ? saved.activeView
            : defaultViewForRole(restoredRole);
          setSessionRole(restoredRole);
          setActiveView(restoredView);
          setRolePickerOpen(saved.rolePickerOpen);
          setActiveCategory(saved.activeCategory);
          setServiceBuyerSection(saved.serviceBuyerSection);
          setSupplierTab(saved.supplierTab);
          if (
            (restoredRole === 'admin' || restoredRole === 'employee') &&
            !primaryAdmin
          ) {
            setAccessChecked(false);
          } else {
            setAccessChecked(true);
          }
        } else if (
          saved &&
          saved.uid === null &&
          (saved.sessionRole === 'buyer' || saved.sessionRole === 'service_buyer')
        ) {
          // Guest signed in while browsing -> keep them right where they were
          const restoredRole = saved.sessionRole;
          const restoredView = isViewCompatibleWithRole(restoredRole, saved.activeView)
            ? saved.activeView
            : defaultViewForRole(restoredRole);
          setSessionRole(restoredRole);
          setActiveView(restoredView);
          setRolePickerOpen(false);
          setActiveCategory(saved.activeCategory);
          setServiceBuyerSection(saved.serviceBuyerSection);
          setAccessChecked(true);
        } else {
          // Brand new sign-in or switched account -> open directly to Product Buyer
          setSessionRole('buyer');
          setRolePickerOpen(false);
          setActiveView('shop');
          setAccessChecked(primaryAdmin);
        }

        // Fetch cryptographically verified server-side Admin / Employee access permissions
        void fetchMyAccess()
          .then((profile) => {
            const resolvedAdmin = primaryAdmin || profile.isAdmin;
            const resolvedEmployee = resolvedAdmin || profile.isEmployee;
            setServerIsAdmin(profile.isAdmin);
            setServerIsEmployee(profile.isEmployee);
            setEmployeeRecord(profile.employeeRecord);
            if (profile.adminEmails && profile.adminEmails.length > 0) {
              setAdminEmails(profile.adminEmails);
            }
            setAccessChecked(true);

            const wantedPortal = pendingStaffPortalRef.current;
            if (wantedPortal) {
              pendingStaffPortalRef.current = null;
              const allowed = wantedPortal === 'admin' ? resolvedAdmin : resolvedEmployee;
              if (allowed) {
                setSessionRole(wantedPortal);
                setActiveView(wantedPortal);
                setRolePickerOpen(false);
                setDeniedPortal(null);
                showToast(
                  wantedPortal === 'admin'
                    ? 'Opened D-Zone Admin Console.'
                    : 'Opened D-Zone Employee Portal.'
                );
              } else {
                setRolePickerOpen(false);
                setDeniedPortal(wantedPortal);
              }
              return;
            }

            const currentSaved = readPersistedNavSession();
            if (currentSaved && currentSaved.uid === user.uid) {
              if (currentSaved.sessionRole === 'admin' && !resolvedAdmin) {
                setSessionRole('buyer');
                setActiveView('shop');
                setRolePickerOpen(false);
              } else if (currentSaved.sessionRole === 'employee' && !resolvedEmployee) {
                setSessionRole('buyer');
                setActiveView('shop');
                setRolePickerOpen(false);
              }
            }
          })
          .catch(() => {
            setServerIsAdmin(false);
            setServerIsEmployee(false);
            setEmployeeRecord(null);
            setAccessChecked(true);
            const wantedPortal = pendingStaffPortalRef.current;
            if (wantedPortal) {
              pendingStaffPortalRef.current = null;
              if (primaryAdmin) {
                setSessionRole(wantedPortal);
                setActiveView(wantedPortal);
                setRolePickerOpen(false);
                setDeniedPortal(null);
              } else {
                setRolePickerOpen(false);
                setDeniedPortal(wantedPortal);
              }
            } else {
              const currentSaved = readPersistedNavSession();
              if (
                currentSaved &&
                currentSaved.uid === user.uid &&
                (currentSaved.sessionRole === 'admin' || currentSaved.sessionRole === 'employee') &&
                !primaryAdmin
              ) {
                setSessionRole('buyer');
                setActiveView('shop');
                setRolePickerOpen(false);
              }
            }
          });
      }
    });
    return unsubscribe;
  }, []);

  // Shop catalog listener (also powers Employee Portal Catalog Monitor & Python AI Engine)
  useEffect(() => {
    if (!authReady || showRoleChooser || isRestoringWorkspace || (!isMarketplaceUser && userRole !== 'employee')) return;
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
  }, [authReady, isMarketplaceUser, userRole, showRoleChooser, isRestoringWorkspace]);

  const uid = firebaseUser?.uid ?? null;

  // Identity listeners for signed-in user (profile, sellerStore, serviceProvider)
  useEffect(() => {
    if (!authReady || !uid) return;

    setProfileLoaded(false);
    setSellerStoreLoaded(false);
    setServiceProviderLoaded(false);
    setUserProfile(null);
    setSellerStore(null);
    setServiceProvider(null);

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
          setProfileLoaded(true);
        } else if (!snap.metadata.fromCache) {
          setUserProfile(null);
          setProfileLoaded(true);
        }
      },
      (error) => {
        setProfileLoaded(true);
        handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    );

    const unsubSellerStore = onSnapshot(
      doc(db, 'sellers', uid),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          setSellerStore(snap.data() as SellerStore);
          setSellerStoreLoaded(true);
        } else if (!snap.metadata.fromCache) {
          setSellerStore(null);
          setSellerStoreLoaded(true);
        }
      },
      (error) => {
        setSellerStoreLoaded(true);
        handleFirestoreError(error, OperationType.GET, `sellers/${uid}`);
      }
    );

    const unsubServiceProvider = onSnapshot(
      doc(db, 'serviceProviders', uid),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.exists()) {
          setServiceProvider(snap.data() as ServiceProviderProfile);
          setServiceProviderLoaded(true);
        } else if (!snap.metadata.fromCache) {
          setServiceProvider(null);
          setServiceProviderLoaded(true);
        }
      },
      (error) => {
        setServiceProviderLoaded(true);
        console.warn('serviceProviders listener awaiting published rules:', error.message);
      }
    );

    // Safety guard so offline mode never hangs the store/provider restore indicator
    const settleTimer = window.setTimeout(() => {
      setProfileLoaded(true);
      setSellerStoreLoaded(true);
      setServiceProviderLoaded(true);
    }, 3500);

    return () => {
      window.clearTimeout(settleTimer);
      unsubProfile();
      unsubSellerStore();
      unsubServiceProvider();
    };
  }, [authReady, uid]);

  // Live Admin approval listeners for Seller & Service Supplier roles
  useEffect(() => {
    if (!authReady || !uid) {
      setSellerApproved(false);
      setServiceSupplierApproved(false);
      return;
    }
    const unsubSellerKyc = subscribeVendorKycByRole(uid, 'seller', (rec) => {
      setSellerApproved(rec?.status === 'verified');
    });
    const unsubSupplierKyc = subscribeVendorKycByRole(uid, 'service_supplier', (rec) => {
      setServiceSupplierApproved(rec?.status === 'verified');
    });
    return () => {
      unsubSellerKyc();
      unsubSupplierKyc();
    };
  }, [authReady, uid]);

  // Real-time Surrounding Job Alerts listener (only active once Service Supplier is approved by Admin!)
  useEffect(() => {
    if (!authReady || !uid || !serviceProvider || !serviceSupplierApproved) {
      setIncomingServiceAlerts([]);
      setLiveAlertBanner(null);
      alertsInitializedRef.current = false;
      return;
    }

    const alertsQuery = query(
      collection(db, 'serviceAlerts'),
      where('providerId', '==', uid),
      limit(50)
    );

    const unsubAlerts = onSnapshot(
      alertsQuery,
      (snap) => {
        const docs = sortByCreatedDesc(snap.docs.map((d) => d.data() as ServiceAlert));
        setIncomingServiceAlerts(docs);

        if (!alertsInitializedRef.current) {
          alertsInitializedRef.current = true;
          return;
        }

        for (const change of snap.docChanges()) {
          if (change.type === 'added') {
            const alert = change.doc.data() as ServiceAlert;
            if (alert.status === 'new') {
              if (alertSoundRef.current) {
                playServiceAlertChime();
              }
              dispatchBrowserAlertNotification(alert);
              setLiveAlertBanner(alert);
            }
          }
        }
      },
      (error) => {
        console.warn('serviceAlerts listener:', error.message);
      }
    );

    return unsubAlerts;
  }, [authReady, uid, serviceProvider, serviceSupplierApproved]);

  // Service Buyer live discovery & bookings listeners
  useEffect(() => {
    if (!authReady || showRoleChooser || activeView !== 'services') {
      return;
    }

    setLoadingServices(true);

    const unsubOnlinePros = onSnapshot(
      query(collection(db, 'serviceProviders'), where('isOnline', '==', true), limit(80)),
      (snap) => {
        setOnlineServiceProviders(snap.docs.map((d) => d.data() as ServiceProviderProfile));
      },
      (error) => {
        showToast(formatAuthError(error));
      }
    );

    const unsubLiveOfferings = onSnapshot(
      query(collection(db, 'serviceOfferings'), where('status', '==', 'active'), limit(60)),
      (snap) => {
        setLiveServiceOfferings(
          sortByCreatedDesc(snap.docs.map((d) => d.data() as ServiceOffering))
        );
        setLoadingServices(false);
      },
      (error) => {
        setLoadingServices(false);
        console.warn('serviceOfferings listener:', error.message);
      }
    );

    let unsubBuyerBookings: (() => void) | null = null;
    if (uid) {
      unsubBuyerBookings = onSnapshot(
        query(collection(db, 'serviceBookings'), where('buyerId', '==', uid), limit(50)),
        (snap) => {
          setBuyerServiceBookings(
            sortByCreatedDesc(snap.docs.map((d) => d.data() as ServiceBooking))
          );
        },
        (error) => {
          console.warn('buyer serviceBookings listener:', error.message);
        }
      );
    } else {
      setBuyerServiceBookings([]);
    }

    return () => {
      unsubOnlinePros();
      unsubLiveOfferings();
      if (unsubBuyerBookings) unsubBuyerBookings();
    };
  }, [authReady, uid, activeView, showRoleChooser]);

  // Service Supplier assigned bookings & custom offerings listeners
  useEffect(() => {
    if (!authReady || !uid || showRoleChooser || activeView !== 'service_supplier') {
      return;
    }

    const unsubAssigned = onSnapshot(
      query(collection(db, 'serviceBookings'), where('assignedProviderId', '==', uid), limit(60)),
      (snap) => {
        setAssignedServiceBookings(
          sortByCreatedDesc(snap.docs.map((d) => d.data() as ServiceBooking))
        );
      },
      (error) => {
        showToast(formatAuthError(error));
      }
    );

    const unsubMyOfferings = onSnapshot(
      query(collection(db, 'serviceOfferings'), where('providerId', '==', uid), limit(50)),
      (snap) => {
        setSupplierServiceOfferings(
          sortByCreatedDesc(snap.docs.map((d) => d.data() as ServiceOffering))
        );
      },
      (error) => {
        console.warn('supplier serviceOfferings listener:', error.message);
      }
    );

    return () => {
      unsubAssigned();
      unsubMyOfferings();
    };
  }, [authReady, uid, activeView, showRoleChooser]);

  // Buyer-scoped product cart/wishlist/orders listeners
  useEffect(() => {
    if (!authReady || !uid || showRoleChooser || !isMarketplaceUser) {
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
  }, [authReady, uid, isMarketplaceUser, showRoleChooser]);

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

  // Admin-only listeners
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

  // Auto-provision user profile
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

  const newServiceAlertCount = useMemo(
    () => incomingServiceAlerts.filter((a) => a.status === 'new').length,
    [incomingServiceAlerts]
  );

  const openAuthForMode = (mode: AccountMode) => {
    setAuthDefaultMode(mode);
    setAuthModalOpen(true);
  };

  const handleOpenAttachmentOrder = (desk: 'medicines' | 'kirana') => {
    setAttachmentModalDesk(desk);
    setAttachmentModalOpen(true);
  };

  const handleAfterGoogleSignIn = (user: User, isAccountSwitch = false) => {
    let shouldResumeAttachment =
      pendingResumeAttachmentModalRef.current ||
      Date.now() - resumedAttachmentAtRef.current < 5000;
    if (!shouldResumeAttachment) {
      try {
        shouldResumeAttachment =
          window.sessionStorage.getItem('dzone_resume_attachment_after_auth') === '1';
      } catch {
        // Ignore storage errors
      }
    }
    const pendingRole = pendingRoleAfterAuthRef.current;
    pendingRoleAfterAuthRef.current = null;

    if (shouldResumeAttachment) {
      pendingResumeAttachmentModalRef.current = false;
      resumedAttachmentAtRef.current = Date.now();
      try {
        window.sessionStorage.removeItem('dzone_resume_attachment_after_auth');
      } catch {
        // Ignore storage errors
      }
      setSessionRole('buyer');
      setRolePickerOpen(false);
      setActiveView('shop');
      setAttachmentModalOpen(true);
      showToast('Signed in! Your shopping list upload is restored and ready to submit.');
    } else if (pendingRole && pendingRole !== 'admin' && pendingRole !== 'employee') {
      setSessionRole(pendingRole);
      setRolePickerOpen(false);
      setActiveView(defaultViewForRole(pendingRole));
    } else if (attachmentModalOpen) {
      setSessionRole('buyer');
      setRolePickerOpen(false);
      setActiveView('shop');
    } else if (!isAccountSwitch && sessionRole && !rolePickerOpen) {
      // Keep the user right where they were browsing when signing in from an active page
      setRolePickerOpen(false);
    } else {
      clearPersistedNavSession();
      setSessionRole('buyer');
      setRolePickerOpen(false);
      setActiveView('shop');
    }
    setCartOpen(false);
    setWishlistOpen(false);
    setSelectedProduct(null);
    void ensureUserProfileExists(user, 'buyer').catch(() => {});
  };

  const handleSelectRole = (role: UserRole) => {
    setMobileSidebarOpen(false);
    setOptionsDrawerOpen(false);
    // Guests can immediately enter Product Buyer or Service Buyer; partner/staff roles prompt sign-in
    if (!firebaseUser) {
      if (role === 'admin') {
        setDeniedPortal('admin');
        return;
      }
      if (role === 'employee') {
        setDeniedPortal('employee');
        return;
      }
      if (role === 'seller' || role === 'service_supplier') {
        pendingRoleAfterAuthRef.current = role;
        openAuthForMode(role === 'seller' ? 'seller' : 'buyer');
        showToast(
          role === 'seller'
            ? 'Sign in with Google to open your Product Seller workspace.'
            : 'Sign in with Google to register or open Service Supplier Hub.'
        );
        return;
      }
      setSessionRole(role);
      setRolePickerOpen(false);
      setActiveView(role === 'service_buyer' ? 'services' : 'shop');
      if (role === 'service_buyer') setServiceBuyerSection('find');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const resolvedRole: UserRole =
      role === 'admin' && !isAdmin
        ? 'buyer'
        : role === 'employee' && !isEmployee
          ? 'buyer'
          : role;
    setSessionRole(resolvedRole);
    setRolePickerOpen(false);
    if (resolvedRole === 'admin') {
      setActiveView('admin');
      showToast('Opened D-Zone Admin Console.');
    } else if (resolvedRole === 'employee') {
      setActiveView('employee');
      showToast('Opened D-Zone Employee Portal.');
    } else if (resolvedRole === 'seller') {
      setActiveView('seller');
      showToast('Opened D-Zone Seller Hub.');
    } else if (resolvedRole === 'service_buyer') {
      setActiveView('services');
      setServiceBuyerSection('find');
      showToast('Opened Service Buyer.');
    } else if (resolvedRole === 'service_supplier') {
      setActiveView('service_supplier');
      setSupplierTab('alerts');
      showToast('Opened Service Supplier Hub.');
    } else {
      setActiveView('shop');
      showToast('Opened Product Buyer.');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenRolePicker = () => {
    setMobileSidebarOpen(false);
    setOptionsDrawerOpen(false);
    setCartOpen(false);
    setWishlistOpen(false);
    setSelectedProduct(null);
    setRolePickerOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGlobalSwitchAccount = async () => {
    try {
      const cred = await signInWithGoogle();
      handleAfterGoogleSignIn(cred.user, true);
      showToast(
        `Signed in as ${cred.user.email || cred.user.displayName || 'account'}.`
      );
    } catch (err) {
      showToast(formatAuthError(err));
    }
  };

  const handleGlobalSignOut = async () => {
    try {
      clearPersistedNavSession();
      setOptionsDrawerOpen(false);
      setSessionRole('buyer');
      setRolePickerOpen(false);
      setActiveView('shop');
      setActiveCategory('All');
      setServiceBuyerSection('find');
      setSupplierTab('alerts');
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
      void logUserTrainingSignal({
        eventType: 'activity',
        action: 'add_to_bag',
        category: product.category,
        text: `${product.title} ${product.brand}`,
        userLabel: firebaseUser.email || 'buyer',
      });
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
    if (!exists) {
      void logUserTrainingSignal({
        eventType: 'activity',
        action: 'wishlist_save',
        category: product.category,
        text: `${product.title} ${product.brand}`,
        userLabel: firebaseUser.email || 'buyer',
      });
    }
  };

  const handleNavigateMarketplaceView = (view: AppView) => {
    if (showRoleChooser) return;

    // Strictly restrict Admin and Employee top-level tabs to verified staff/admins only
    if (view === 'admin') {
      if (!isAdmin || !firebaseUser) {
        setDeniedPortal('admin');
        return;
      }
      setSessionRole('admin');
      setActiveView('admin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (view === 'employee') {
      if (!isEmployee || !firebaseUser) {
        setDeniedPortal('employee');
        return;
      }
      setSessionRole('employee');
      setActiveView('employee');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (view === 'support') {
      setActiveView('support');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (userRole === 'seller') {
      setActiveView('seller');
    } else if (
      view === 'shop' ||
      view === 'services' ||
      view === 'service_supplier' ||
      view === 'orders'
    ) {
      setActiveView(view);
      if (firebaseUser) {
        const nextRole: UserRole =
          view === 'services'
            ? 'service_buyer'
            : view === 'service_supplier'
              ? 'service_supplier'
              : 'buyer';
        setSessionRole(nextRole);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Build focused Left Sidebar Navigation exclusively for the active marketplace role
  const marketplaceSidebarConfig = useMemo<{
    roleTitle: string;
    roleCategory: string;
    sections: RoleSidebarSection[];
  }>(() => {
    if (userRole === 'service_buyer') {
      const liveBookingsCount = buyerServiceBookings.filter(
        (b) => b.status !== 'completed' && b.status !== 'cancelled'
      ).length;
      return {
        roleTitle: 'Service Buyer',
        roleCategory: 'Shop & Book',
        sections: [
          {
            title: 'Local Services',
            items: [
              {
                id: 'svc-find',
                label: 'Find & Book Service',
                icon: Search,
                active: activeView === 'services' && serviceBuyerSection === 'find',
                onClick: () => {
                  setActiveView('services');
                  setServiceBuyerSection('find');
                },
              },
              {
                id: 'svc-bookings',
                label: 'My Service Bookings',
                icon: Sparkles,
                badge: liveBookingsCount,
                active: activeView === 'services' && serviceBuyerSection === 'bookings',
                onClick: () => {
                  setActiveView('services');
                  setServiceBuyerSection('bookings');
                },
              },
            ],
          },
          {
            title: 'Help',
            items: [
              {
                id: 'svc-support',
                label: 'Support & Tickets',
                icon: LifeBuoy,
                active: activeView === 'support',
                onClick: () => setActiveView('support'),
              },
            ],
          },
        ],
      };
    }

    if (userRole === 'service_supplier') {
      if (!serviceSupplierApproved) {
        return {
          roleTitle: 'Service Supplier',
          roleCategory: serviceProvider ? 'Waiting for Approval' : 'Partner Registration',
          sections: [
            {
              title: 'Partner Access',
              items: [
                {
                  id: 'sup-approval',
                  label: serviceProvider ? 'Approval Status' : 'Partner Registration',
                  icon: Clock,
                  active: activeView === 'service_supplier',
                  onClick: () => setActiveView('service_supplier'),
                },
              ],
            },
            {
              title: 'Help',
              items: [
                {
                  id: 'sup-support',
                  label: 'Partner Support',
                  icon: LifeBuoy,
                  active: activeView === 'support',
                  onClick: () => setActiveView('support'),
                },
              ],
            },
          ],
        };
      }

      return {
        roleTitle: 'Service Supplier',
        roleCategory: 'Partner & Earn',
        sections: [
          {
            title: 'Partner Operations',
            items: [
              {
                id: 'sup-alerts',
                label: 'Nearby Job Alerts',
                icon: BellRing,
                badge: newServiceAlertCount,
                active: activeView === 'service_supplier' && supplierTab === 'alerts',
                onClick: () => {
                  setActiveView('service_supplier');
                  setSupplierTab('alerts');
                },
              },
              {
                id: 'sup-delivery',
                label: 'Delivery Boy Desk',
                icon: Bike,
                active: activeView === 'service_supplier' && supplierTab === 'delivery',
                onClick: () => {
                  setActiveView('service_supplier');
                  setSupplierTab('delivery');
                },
              },
              {
                id: 'sup-jobs',
                label: 'Assigned Jobs',
                icon: Briefcase,
                badge: assignedServiceBookings.filter(
                  (b) => b.status !== 'completed' && b.status !== 'cancelled'
                ).length,
                active: activeView === 'service_supplier' && supplierTab === 'jobs',
                onClick: () => {
                  setActiveView('service_supplier');
                  setSupplierTab('jobs');
                },
              },
              {
                id: 'sup-menu',
                label: 'My Service Menu',
                icon: ClipboardList,
                active: activeView === 'service_supplier' && supplierTab === 'menu',
                onClick: () => {
                  setActiveView('service_supplier');
                  setSupplierTab('menu');
                },
              },
              {
                id: 'sup-profile',
                label: 'Coverage & Gov KYC',
                icon: Settings,
                active: activeView === 'service_supplier' && supplierTab === 'profile',
                onClick: () => {
                  setActiveView('service_supplier');
                  setSupplierTab('profile');
                },
              },
            ],
          },
          {
            title: 'Help',
            items: [
              {
                id: 'sup-support',
                label: 'Partner Support',
                icon: LifeBuoy,
                active: activeView === 'support',
                onClick: () => setActiveView('support'),
              },
            ],
          },
        ],
      };
    }

    // Default: Product Buyer
    return {
      roleTitle: 'Product Buyer',
      roleCategory: 'Shop & Book',
      sections: [
        {
          title: 'Shopping',
          items: [
            {
              id: 'buyer-shop',
              label: 'Storefront & Search',
              icon: Search,
              active: activeView === 'shop',
              onClick: () => {
                setActiveView('shop');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              },
            },
            {
              id: 'buyer-bag',
              label: 'Shopping Bag',
              icon: ShoppingBag,
              badge: bagCount,
              active: cartOpen,
              onClick: () => setCartOpen(true),
            },
            {
              id: 'buyer-wishlist',
              label: 'Wishlist',
              icon: Heart,
              badge: wishlistItems.length,
              active: wishlistOpen,
              onClick: () => {
                if (!firebaseUser) openAuthForMode('buyer');
                else setWishlistOpen(true);
              },
            },
          ],
        },
        {
          title: 'Quick Assisted Orders',
          items: [
            {
              id: 'buyer-kirana',
              label: 'Upload Kirana List',
              icon: ShoppingBasket,
              active: false,
              onClick: () => handleOpenAttachmentOrder('kirana'),
            },
            {
              id: 'buyer-meds',
              label: 'Medicine Prescription',
              icon: HeartPulse,
              active: false,
              onClick: () => handleOpenAttachmentOrder('medicines'),
            },
          ],
        },
        {
          title: 'Account & Help',
          items: [
            {
              id: 'buyer-orders',
              label: 'My Orders & Profile',
              icon: firebaseUser ? Package : UserIcon,
              active: activeView === 'orders',
              onClick: () => setActiveView('orders'),
            },
            {
              id: 'buyer-support',
              label: 'Customer Support',
              icon: LifeBuoy,
              active: activeView === 'support',
              onClick: () => setActiveView('support'),
            },
          ],
        },
      ],
    };
  }, [
    userRole,
    activeView,
    serviceBuyerSection,
    supplierTab,
    buyerServiceBookings,
    newServiceAlertCount,
    assignedServiceBookings,
    bagCount,
    wishlistItems.length,
    cartOpen,
    wishlistOpen,
    firebaseUser,
    serviceSupplierApproved,
    serviceProvider,
  ]);

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-[#171514]">
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <Navbar
        userRole={userRole}
        activeView={activeView}
        bagCount={bagCount}
        isSignedIn={Boolean(firebaseUser)}
        choosingRole={showRoleChooser}
        onToggleOptions={() => setOptionsDrawerOpen((v) => !v)}
        onGoHome={() => {
          setOptionsDrawerOpen(false);
          handleSelectRole('buyer');
        }}
        onOpenBag={() => setCartOpen(true)}
        onOpenAuth={() => openAuthForMode('buyer')}
      />

      <OptionsMenuDrawer
        isOpen={optionsDrawerOpen && !showRoleChooser}
        currentRole={userRole}
        accountLabel={
          firebaseUser?.email ||
          userProfile?.displayName ||
          'Guest browsing'
        }
        isSignedIn={Boolean(firebaseUser)}
        canAccessEmployee={isEmployee}
        canAccessAdmin={isAdmin}
        workspaceSections={isMarketplaceUser ? marketplaceSidebarConfig.sections : []}
        newServiceAlertCount={newServiceAlertCount}
        onClose={() => setOptionsDrawerOpen(false)}
        onSelectRole={handleSelectRole}
        onOpenAllRoles={handleOpenRolePicker}
        onSignIn={() => openAuthForMode('buyer')}
        onSwitchAccount={() => void handleGlobalSwitchAccount()}
        onSignOut={() => void handleGlobalSignOut()}
      />

      <AnimatePresence mode="wait">
        {isRestoringWorkspace ? (
          <GlossyViewTransition key="view-restoring-session">
            <main className="max-w-xl mx-auto px-4 sm:px-6 py-24 text-center">
              <div className="bg-white border border-[#E7E3DC] p-8 sm:p-10 space-y-3">
                <div className="w-7 h-7 border-2 border-[#9E1B32] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9E1B32]">
                  Resuming Your Session
                </p>
                <h2 className="font-editorial text-2xl font-semibold text-[#171514]">
                  Returning to where you left off...
                </h2>
              </div>
            </main>
          </GlossyViewTransition>
        ) : showRoleChooser ? (
          <GlossyViewTransition key="view-role-chooser">
            <RoleSelectorScreen
              firebaseUser={firebaseUser}
              userProfile={userProfile}
              sellerStore={sellerStore}
              serviceProvider={serviceProvider}
              employeeRecord={employeeRecord}
              newServiceAlertCount={newServiceAlertCount}
              canAccessAdmin={isAdmin}
              canAccessEmployee={isEmployee}
              currentRole={sessionRole}
              canDismiss={sessionRole !== null}
              onSelectRole={handleSelectRole}
              onDismiss={() => setRolePickerOpen(false)}
              onOpenAuth={() => openAuthForMode('buyer')}
              onSwitchAccount={handleGlobalSwitchAccount}
              onSignOut={handleGlobalSignOut}
            />
          </GlossyViewTransition>
        ) : (
          <>
            {userRole === 'admin' && isAdmin && firebaseUser && (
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
                  adminEmails={adminEmails}
                  onAdminEmailsChanged={setAdminEmails}
                  onOpenEmployeePortal={() => handleNavigateMarketplaceView('employee')}
                  onOpenRolePicker={handleOpenRolePicker}
                  onSwitchAccount={handleGlobalSwitchAccount}
                  onSignOut={handleGlobalSignOut}
                  onNotify={showToast}
                />
              </GlossyViewTransition>
            )}

            {userRole === 'employee' && isEmployee && firebaseUser && (
              <GlossyViewTransition key="view-employee">
                <EmployeePortal
                  firebaseUser={firebaseUser}
                  employeeRecord={employeeRecord}
                  isAdmin={isAdmin}
                  products={liveProducts}
                  orders={allOrders}
                  onOpenAdminTab={
                    isAdmin ? () => handleNavigateMarketplaceView('admin') : undefined
                  }
                  onOpenRolePicker={handleOpenRolePicker}
                  onSwitchAccount={handleGlobalSwitchAccount}
                  onSignOut={handleGlobalSignOut}
                  onNotify={showToast}
                />
              </GlossyViewTransition>
            )}

            {userRole === 'seller' && activeView !== 'support' && (
              <GlossyViewTransition key="view-seller">
                <SellerDashboard
                  firebaseUser={firebaseUser}
                  sellerStore={sellerStore}
                  loadingStore={Boolean(firebaseUser && !sellerStoreLoaded)}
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

            {userRole === 'seller' && activeView === 'support' && (
              <GlossyViewTransition key="view-seller-support">
                <CustomerSupportView
                  key={supportRefreshKey}
                  firebaseUser={firebaseUser}
                  userProfile={userProfile}
                  orders={sellerOrders}
                  serviceBookings={buyerServiceBookings}
                  onOpenAuth={() => openAuthForMode('seller')}
                  onOpenAttachmentOrder={handleOpenAttachmentOrder}
                  onNotify={showToast}
                />
              </GlossyViewTransition>
            )}

            {isMarketplaceUser && (
              <RoleSidebarLayout
                roleTitle={marketplaceSidebarConfig.roleTitle}
                roleCategory={marketplaceSidebarConfig.roleCategory}
                accountLabel={
                  firebaseUser?.email ||
                  userProfile?.displayName ||
                  'Guest browsing'
                }
                isSignedIn={Boolean(firebaseUser)}
                sections={marketplaceSidebarConfig.sections}
                mobileOpen={mobileSidebarOpen}
                onCloseMobile={() => setMobileSidebarOpen(false)}
                onSwitchRole={() => setOptionsDrawerOpen(true)}
                onSignIn={() => openAuthForMode('buyer')}
                onSignOut={() => void handleGlobalSignOut()}
              >
                {activeView === 'shop' && (
                  <GlossyViewTransition key="view-shop">
                    <BuyerStorefront
                      products={liveProducts}
                      loadingProducts={loadingProducts}
                      activeCategory={activeCategory}
                      wishlist={wishlistItems}
                      userProfile={userProfile}
                      isSignedIn={Boolean(firebaseUser)}
                      onCategoryChange={(cat) => {
                        setActiveCategory(cat);
                        if (cat !== 'All') {
                          void logUserTrainingSignal({
                            eventType: 'activity',
                            action: 'category_filter',
                            category: cat,
                            text: cat,
                            userLabel: firebaseUser?.email || 'guest',
                          });
                        }
                      }}
                      onSelectProduct={(prod) => {
                        setSelectedProduct(prod);
                        void logUserTrainingSignal({
                          eventType: 'activity',
                          action: 'product_view',
                          category: prod.category,
                          text: `${prod.title} ${prod.brand}`,
                          userLabel: firebaseUser?.email || 'guest',
                        });
                      }}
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
                      onOpenAttachmentOrder={handleOpenAttachmentOrder}
                    />
                  </GlossyViewTransition>
                )}

                {activeView === 'services' && (
                  <GlossyViewTransition key="view-services">
                    <ServiceBuyerView
                      firebaseUser={firebaseUser}
                      userProfile={userProfile}
                      onlineProviders={onlineServiceProviders}
                      liveOfferings={liveServiceOfferings}
                      loadingServices={loadingServices}
                      buyerBookings={buyerServiceBookings}
                      activeSection={serviceBuyerSection}
                      onSectionChange={setServiceBuyerSection}
                      onOpenAuth={() => openAuthForMode('buyer')}
                      onOpenSupplierTab={() => handleSelectRole('service_supplier')}
                      onNotify={showToast}
                    />
                  </GlossyViewTransition>
                )}

                {activeView === 'service_supplier' && (
                  <GlossyViewTransition key="view-service-supplier">
                    <ServiceSupplierDashboard
                      firebaseUser={firebaseUser}
                      userProfile={userProfile}
                      providerProfile={serviceProvider}
                      loadingProvider={Boolean(firebaseUser && !serviceProviderLoaded)}
                      incomingAlerts={incomingServiceAlerts}
                      assignedBookings={assignedServiceBookings}
                      providerOfferings={supplierServiceOfferings}
                      soundEnabled={alertSoundEnabled}
                      controlledTab={supplierTab}
                      onTabChange={setSupplierTab}
                      onToggleSound={() => setAlertSoundEnabled((v) => !v)}
                      onOpenAuth={() => openAuthForMode('buyer')}
                      onOpenRolePicker={handleOpenRolePicker}
                      onSignOut={handleGlobalSignOut}
                      onNotify={showToast}
                    />
                  </GlossyViewTransition>
                )}

                {activeView === 'orders' && (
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

                {activeView === 'support' && (
                  <GlossyViewTransition key="view-support">
                    <CustomerSupportView
                      key={supportRefreshKey}
                      firebaseUser={firebaseUser}
                      userProfile={userProfile}
                      orders={buyerOrders}
                      serviceBookings={buyerServiceBookings}
                      onOpenAuth={() => openAuthForMode('buyer')}
                      onOpenAttachmentOrder={handleOpenAttachmentOrder}
                      onNotify={showToast}
                    />
                  </GlossyViewTransition>
                )}
              </RoleSidebarLayout>
            )}
          </>
        )}
      </AnimatePresence>

      <SiteFooter
        firebaseUser={firebaseUser}
        isAdmin={isAdmin}
        isEmployee={isEmployee}
        onRequestPortal={(portal) => {
          if (portal === 'admin') {
            if (!firebaseUser || !isAdmin) {
              setDeniedPortal('admin');
              return;
            }
            handleSelectRole('admin');
            return;
          }
          if (portal === 'employee') {
            if (!firebaseUser || !isEmployee) {
              setDeniedPortal('employee');
              return;
            }
            handleSelectRole('employee');
            return;
          }
          if (portal === 'service_supplier') {
            handleSelectRole('service_supplier');
            return;
          }
          handleSelectRole('seller');
        }}
        onOpenSupport={() => {
          if (sessionRole === null) setSessionRole('buyer');
          setRolePickerOpen(false);
          setActiveView('support');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <PortalAccessDeniedModal
        portal={deniedPortal}
        firebaseUser={firebaseUser}
        adminEmail={adminEmails[0] || appConfig.access.primaryAdminEmail}
        onClose={() => setDeniedPortal(null)}
        onSignIn={(requestedPortal) => {
          pendingStaffPortalRef.current = requestedPortal;
          openAuthForMode('buyer');
        }}
        onSwitchAccount={async (requestedPortal) => {
          pendingStaffPortalRef.current = requestedPortal;
          await handleGlobalSwitchAccount();
        }}
        onNotify={showToast}
      />

      {!showRoleChooser && isMarketplaceUser && (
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

      <OrderByAttachmentModal
        isOpen={attachmentModalOpen}
        initialDesk={attachmentModalDesk}
        userProfile={userProfile}
        isSignedIn={Boolean(firebaseUser)}
        onClose={() => setAttachmentModalOpen(false)}
        onRequireAuth={() => {
          pendingRoleAfterAuthRef.current = 'buyer';
          pendingResumeAttachmentModalRef.current = true;
          try {
            window.sessionStorage.setItem('dzone_resume_attachment_after_auth', '1');
          } catch {
            // Ignore storage errors
          }
          setAttachmentModalOpen(false);
          openAuthForMode('buyer');
        }}
        onCreated={() => {
          setSupportRefreshKey((k) => k + 1);
          setActiveView('support');
        }}
        onNotify={showToast}
      />

      <AuthModal
        isOpen={authModalOpen}
        firebaseUser={firebaseUser}
        userProfile={userProfile}
        sellerStore={sellerStore}
        defaultMode={authDefaultMode}
        onClose={() => {
          setAuthModalOpen(false);
          if (!firebaseUser && pendingResumeAttachmentModalRef.current) {
            pendingResumeAttachmentModalRef.current = false;
            pendingRoleAfterAuthRef.current = null;
            try {
              window.sessionStorage.removeItem('dzone_resume_attachment_after_auth');
            } catch {
              // Ignore storage errors
            }
            setAttachmentModalOpen(true);
          }
        }}
        onSignedIn={handleAfterGoogleSignIn}
        onSuccess={(role) => {
          handleSelectRole(role);
        }}
      />

      {/* Rapido/Ola-style First-Come Live Vendor Order & Service Popup (only for Admin-approved partners) */}
      <VendorRapidoAlertOverlay
        enabled={Boolean(
          firebaseUser &&
            !showRoleChooser &&
            ((userRole === 'seller' && sellerApproved) ||
              (userRole === 'service_supplier' && serviceSupplierApproved))
        )}
        vendorUid={uid}
        soundEnabled={alertSoundEnabled}
        onNotify={showToast}
      />

      {/* Live Incoming Surrounding Service Request Alert Banner */}
      <AnimatePresence>
        {liveAlertBanner && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="fixed top-16 md:top-20 right-4 left-4 sm:left-auto sm:w-[400px] z-50 bg-[#171514] text-white border border-[#9E1B32] shadow-2xl p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <BellRing className="w-5 h-5 text-[#F4B8C2] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#F4B8C2]">
                    New Nearby Service Order ·{' '}
                    {liveAlertBanner.distanceKm >= 0
                      ? `${liveAlertBanner.distanceKm.toFixed(1)} km`
                      : liveAlertBanner.matchReason}
                  </p>
                  <p className="text-sm font-semibold mt-0.5">{liveAlertBanner.serviceTitle}</p>
                  <p className="text-xs text-white/75 mt-0.5">
                    {liveAlertBanner.areaLabel} · {liveAlertBanner.scheduledSlot}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLiveAlertBanner(null)}
                className="text-white/60 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setLiveAlertBanner(null);
                  setRolePickerOpen(false);
                  if (firebaseUser) {
                    setSessionRole('service_supplier');
                  }
                  setActiveView('service_supplier');
                }}
                className="gloss-btn px-3.5 min-h-[34px] bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold cursor-pointer"
              >
                Open Service Supplier &amp; Accept
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
