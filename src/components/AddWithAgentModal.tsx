import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ImagePlus,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  runIntakeAgent,
  type AgentChatMessage,
  type AgentIntakeMode,
  type AnyAgentDraft,
  type EmployeeAgentDraft,
  type FinanceAgentDraft,
  type ProductAgentDraft,
  type ServiceAgentDraft,
} from '../lib/agentClient';
import { formatINR } from '../lib/format';
import { uploadAttachedProductImage } from '../lib/imageUpload';

const MAX_AGENT_PHOTOS = 6;

interface UploadedPhotoItem {
  imageRef: string;
  previewDataUrl: string;
}

interface ChatDisplayMessage extends AgentChatMessage {
  photoPreviews?: string[];
}

interface AddWithAgentModalProps {
  open: boolean;
  mode: AgentIntakeMode;
  sellerId?: string;
  context?: Record<string, unknown>;
  onClose: () => void;
  onApplyDraft: (draft: AnyAgentDraft) => void;
  onPublishDraft?: (draft: AnyAgentDraft) => Promise<void>;
}

const MODE_META: Record<
  AgentIntakeMode,
  {
    eyebrow: string;
    title: string;
    subtitle: string;
    openingPrompt: string;
    starterSuggestions: string[];
    publishLabel: string;
    publishingLabel: string;
    applyLabel: string;
    readyBannerTitle: string;
    footerNote: string;
  }
> = {
  product: {
    eyebrow: 'D-Zone Catalog Agent',
    title: 'Add Product with Agent',
    subtitle:
      'Chat naturally, paste a public Instagram or product link, or attach photos right here. I will fill everything in and publish directly.',
    openingPrompt:
      'What product would you like to add or restock today? Tell me what you are selling, or paste a public Instagram post/reel link or product URL — I will fetch the details and photo automatically!',
    starterSuggestions: [
      'Kanjeevaram silk saree, ₹3,499',
      'HP Pavilion 15 Laptop, ₹54,999',
      'Men’s navy cotton kurta, ₹1,299',
      '1 kg organic basmati rice, ₹240',
    ],
    publishLabel: 'Publish Product Now',
    publishingLabel: 'Publishing Product...',
    applyLabel: 'Review / Edit in Form',
    readyBannerTitle: 'All product details & photos are ready to publish!',
    footerNote: 'Everything is collected right in chat — publish directly or review in form.',
  },
  service: {
    eyebrow: 'D-Zone Service Agent',
    title: 'Add Service with Agent',
    subtitle:
      'Describe the home service you offer. I will ask for every required detail, categorize it, and publish it directly from chat.',
    openingPrompt:
      'What home service would you like to publish or restock? Tell me what you do, your price, duration, and how many slots are available.',
    starterSuggestions: [
      'Split AC foam-jet cleaning, ₹599',
      'Women’s home waxing & facial, ₹999',
      'Full bathroom deep cleaning, ₹499',
      'RO filter change & TDS check, ₹699',
    ],
    publishLabel: 'Publish Service Now',
    publishingLabel: 'Publishing Service...',
    applyLabel: 'Review / Edit in Form',
    readyBannerTitle: 'All service details are ready to go live!',
    footerNote: 'Publish directly from chat or open the form to tweak anything.',
  },
  employee: {
    eyebrow: 'D-Zone HR Onboarding Agent',
    title: 'Add Employee with Agent',
    subtitle:
      'Tell me who is joining and what they do. I will collect all required details in chat and add them directly to your directory.',
    openingPrompt:
      'Who would you like to add to the team? Share their name, role, monthly salary, and email address.',
    starterSuggestions: [
      'Operations Manager, ₹65,000/month',
      'Warehouse Lead in Logistics, ₹42,000',
      'Customer Support Executive, ₹28,000',
    ],
    publishLabel: 'Add Employee Now',
    publishingLabel: 'Adding Employee...',
    applyLabel: 'Review / Edit in Form',
    readyBannerTitle: 'Employee record is complete and ready to save!',
    footerNote: 'Add directly to the employee directory or review in form.',
  },
  finance: {
    eyebrow: 'D-Zone Accounting Agent',
    title: 'Record Entry with Agent',
    subtitle:
      'Describe the transaction, loss, refund, or expense. I will gather any missing info in chat and save it directly to your ledger.',
    openingPrompt:
      'What financial transaction, expense, refund, or loss would you like to record? Include the amount, payment method (Bank/UPI/Cash), and counterparty.',
    starterSuggestions: [
      'Damaged transit refund ₹1,450 via UPI',
      'Paid ₹12,000 marketing ads from Bank',
      'Shipping subsidy ₹3,200 via Bank',
    ],
    publishLabel: 'Save to Ledger Now',
    publishingLabel: 'Saving Entry...',
    applyLabel: 'Review / Edit in Form',
    readyBannerTitle: 'Ledger entry is classified and ready to save!',
    footerNote: 'Save directly to the Finance Ledger or review in form.',
  },
};

interface PreviewRow {
  label: string;
  value: string;
  highlight?: boolean;
}

function buildPreviewRows(mode: AgentIntakeMode, draft: AnyAgentDraft): PreviewRow[] {
  const rows: PreviewRow[] = [];

  if (mode === 'product') {
    const d = draft as ProductAgentDraft;
    if (d.category) rows.push({ label: 'Category', value: d.category, highlight: true });
    if (d.title) rows.push({ label: 'Title', value: d.title });
    if (d.brand) rows.push({ label: 'Brand', value: d.brand });
    if (d.subCategory) rows.push({ label: 'Sub-Category', value: d.subCategory });
    if (d.price !== undefined) {
      const mrpPart = d.mrp && d.mrp > d.price ? ` (MRP ${formatINR(d.mrp)})` : '';
      rows.push({ label: 'Price', value: `${formatINR(d.price)}${mrpPart}` });
    }
    if (d.sizes && d.sizes.length > 0) {
      if (d.sizes.length === 1 && (d.sizes[0] === 'Free Size' || d.sizes[0] === 'Standard')) {
        const qty = d.sizeStock?.[d.sizes[0]] ?? 0;
        rows.push({
          label: 'Stock',
          value:
            d.sizes[0] === 'Free Size'
              ? `Free Size · ${qty} ${qty === 1 ? 'unit' : 'units'}`
              : `${qty} ${qty === 1 ? 'unit' : 'units'} (Standard · No Variants)`,
        });
      } else {
        const summary = d.sizes
          .map((sz) => `${sz}: ${d.sizeStock?.[sz] ?? 0}`)
          .join(' · ');
        rows.push({ label: 'Variants & Stock', value: summary });
      }
    }
    if (d.color) rows.push({ label: 'Colour / Variant', value: d.color });
    if (d.fabric) rows.push({ label: 'Specs / Material', value: d.fabric });
    if (d.description) rows.push({ label: 'Description', value: d.description });
  } else if (mode === 'service') {
    const d = draft as ServiceAgentDraft;
    if (d.category) rows.push({ label: 'Category', value: d.category, highlight: true });
    if (d.title) rows.push({ label: 'Service Title', value: d.title });
    if (d.price !== undefined) {
      const mrpPart = d.mrp && d.mrp > d.price ? ` (MRP ${formatINR(d.mrp)})` : '';
      rows.push({ label: 'Price', value: `${formatINR(d.price)}${mrpPart}` });
    }
    if (d.durationMins !== undefined) {
      rows.push({ label: 'Duration', value: `${d.durationMins} mins` });
    }
    if (d.warrantyDays !== undefined) {
      rows.push({ label: 'Warranty', value: `${d.warrantyDays} days` });
    }
    if (d.stock !== undefined) {
      rows.push({ label: 'Stock / Slots', value: `${d.stock} available` });
    }
    if (d.description) rows.push({ label: 'Description', value: d.description });
  } else if (mode === 'employee') {
    const d = draft as EmployeeAgentDraft;
    if (d.department) rows.push({ label: 'Department', value: d.department, highlight: true });
    if (d.fullName) rows.push({ label: 'Full Name', value: d.fullName });
    if (d.roleTitle) rows.push({ label: 'Role Title', value: d.roleTitle });
    if (d.email) rows.push({ label: 'Email', value: d.email });
    if (d.phone) rows.push({ label: 'Phone', value: d.phone });
    if (d.monthlySalary !== undefined) {
      rows.push({ label: 'Monthly Salary', value: formatINR(d.monthlySalary) });
    }
    if (d.status) rows.push({ label: 'Status', value: d.status });
    if (d.joinedDate) rows.push({ label: 'Joined Date', value: d.joinedDate });
    if (d.notes) rows.push({ label: 'Notes', value: d.notes });
  } else {
    const d = draft as FinanceAgentDraft;
    if (d.type) rows.push({ label: 'Entry Type', value: d.type.toUpperCase(), highlight: true });
    if (d.category) rows.push({ label: 'Category', value: d.category, highlight: true });
    if (d.amount !== undefined) rows.push({ label: 'Amount', value: formatINR(d.amount) });
    if (d.accountName) rows.push({ label: 'Account Rail', value: d.accountName });
    if (d.counterparty) rows.push({ label: 'Counterparty', value: d.counterparty });
    if (d.entryDate) rows.push({ label: 'Date', value: d.entryDate });
    if (d.notes) rows.push({ label: 'Notes', value: d.notes });
  }

  return rows;
}

export function AddWithAgentModal({
  open,
  mode,
  sellerId,
  context,
  onClose,
  onApplyDraft,
  onPublishDraft,
}: AddWithAgentModalProps) {
  const meta = MODE_META[mode];
  const canAttachPhotos = mode === 'product' && Boolean(sellerId);

  const [messages, setMessages] = useState<ChatDisplayMessage[]>([]);
  const [input, setInput] = useState('');
  const [draft, setDraft] = useState<AnyAgentDraft>({});
  const [uploadedPhotos, setUploadedPhotos] = useState<UploadedPhotoItem[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [readyToApply, setReadyToApply] = useState(false);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset conversation whenever modal opens or mode changes
  useEffect(() => {
    if (!open) return;
    setMessages([{ role: 'assistant', content: meta.openingPrompt }]);
    setInput('');
    setDraft({});
    setUploadedPhotos([]);
    setUploadingPhoto(false);
    setQuickReplies(meta.starterSuggestions);
    setMissingFields([]);
    setReadyToApply(false);
    setPublishing(false);
    setErrorMsg(null);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 140);
    return () => window.clearTimeout(timer);
  }, [open, mode, meta.openingPrompt, meta.starterSuggestions]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, uploadingPhoto, readyToApply]);

  const previewRows = useMemo(() => buildPreviewRows(mode, draft), [mode, draft]);
  const hasAnyFields = previewRows.length > 0 || uploadedPhotos.length > 0;
  const needsPhotoNow =
    canAttachPhotos &&
    missingFields.some((f) => f.toLowerCase().includes('photo')) &&
    uploadedPhotos.length === 0;
  const isBusy = loading || uploadingPhoto || publishing;

  const buildFinalDraft = (
    baseDraft: AnyAgentDraft = draft,
    photos: UploadedPhotoItem[] = uploadedPhotos
  ): AnyAgentDraft => {
    if (mode !== 'product') return baseDraft;
    return {
      ...(baseDraft as ProductAgentDraft),
      imageUrls: photos.map((p) => p.imageRef),
    };
  };

  const toApiMessages = (list: ChatDisplayMessage[]): AgentChatMessage[] =>
    list.map(({ role, content }) => ({ role, content }));

  const base64ToImageFile = (base64: string, mimeType: string): File => {
    const cleanMime =
      mimeType === 'image/png' || mimeType === 'image/webp' ? mimeType : 'image/jpeg';
    const ext = cleanMime === 'image/png' ? 'png' : cleanMime === 'image/webp' ? 'webp' : 'jpg';
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], `imported-link-photo.${ext}`, { type: cleanMime });
  };

  const runAgentTurn = async (
    nextMessages: ChatDisplayMessage[],
    baseDraft: AnyAgentDraft,
    currentPhotos: UploadedPhotoItem[]
  ) => {
    setLoading(true);
    try {
      const mergedContext: Record<string, unknown> = {
        ...(context || {}),
        ...(mode === 'product' ? { photoCount: currentPhotos.length } : {}),
      };

      const res = await runIntakeAgent({
        mode,
        messages: toApiMessages(nextMessages),
        currentDraft: baseDraft as Record<string, unknown>,
        context: mergedContext,
      });

      let nextPhotos = currentPhotos;
      let autoPhotoPreview: string | null = null;
      let nextMissing = res.missingFields;
      let nextReady = res.readyToApply;

      if (
        res.fetchedImage &&
        canAttachPhotos &&
        sellerId &&
        currentPhotos.length < MAX_AGENT_PHOTOS
      ) {
        try {
          const imgFile = base64ToImageFile(
            res.fetchedImage.base64,
            res.fetchedImage.mimeType
          );
          const uploaded = await uploadAttachedProductImage(sellerId, imgFile);
          nextPhotos = [
            ...currentPhotos,
            {
              imageRef: uploaded.imageRef,
              previewDataUrl: uploaded.previewDataUrl,
            },
          ];
          setUploadedPhotos(nextPhotos);
          autoPhotoPreview = uploaded.previewDataUrl;
        } catch {
          if (currentPhotos.length === 0) {
            nextMissing = nextMissing.includes('Product Photo')
              ? nextMissing
              : [...nextMissing, 'Product Photo'];
            nextReady = false;
          }
        }
      }

      const mergedDraft = buildFinalDraft(
        {
          ...baseDraft,
          ...res.draft,
        } as AnyAgentDraft,
        nextPhotos
      );

      setDraft(mergedDraft);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.assistantMessage,
          ...(autoPhotoPreview ? { photoPreviews: [autoPhotoPreview] } : {}),
        },
      ]);
      setQuickReplies(res.quickReplies);
      setMissingFields(nextMissing);
      setReadyToApply(nextReady);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach the Agent right now.';
      setErrorMsg(message);
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isBusy) return;

    const nextMessages: ChatDisplayMessage[] = [
      ...messages,
      { role: 'user', content: trimmed },
    ];
    setMessages(nextMessages);
    setInput('');
    setErrorMsg(null);

    await runAgentTurn(nextMessages, buildFinalDraft(), uploadedPhotos);
  };

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !sellerId || isBusy) return;

    const remainingSlots = MAX_AGENT_PHOTOS - uploadedPhotos.length;
    if (remainingSlots <= 0) {
      setErrorMsg(`You can attach up to ${MAX_AGENT_PHOTOS} product photos.`);
      return;
    }

    const toUpload = files.slice(0, remainingSlots);
    setErrorMsg(null);
    setUploadingPhoto(true);

    try {
      const newlyUploaded: UploadedPhotoItem[] = [];
      for (const file of toUpload) {
        const uploaded = await uploadAttachedProductImage(sellerId, file);
        newlyUploaded.push({
          imageRef: uploaded.imageRef,
          previewDataUrl: uploaded.previewDataUrl,
        });
      }

      const nextPhotos = [...uploadedPhotos, ...newlyUploaded];
      const nextDraft = buildFinalDraft(draft, nextPhotos);
      setUploadedPhotos(nextPhotos);
      setDraft(nextDraft);

      const userNote =
        newlyUploaded.length === 1
          ? `Attached 1 product photo (${nextPhotos.length} total).`
          : `Attached ${newlyUploaded.length} product photos (${nextPhotos.length} total).`;

      const nextMessages: ChatDisplayMessage[] = [
        ...messages,
        {
          role: 'user',
          content: userNote,
          photoPreviews: newlyUploaded.map((p) => p.previewDataUrl),
        },
      ];
      setMessages(nextMessages);
      setUploadingPhoto(false);

      await runAgentTurn(nextMessages, nextDraft, nextPhotos);
    } catch (err) {
      setUploadingPhoto(false);
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to upload photo. Try JPG, PNG, or WebP.'
      );
    }
  };

  const handleRemovePhoto = (index: number) => {
    if (isBusy) return;
    const nextPhotos = uploadedPhotos.filter((_, idx) => idx !== index);
    const nextDraft = buildFinalDraft(draft, nextPhotos);
    setUploadedPhotos(nextPhotos);
    setDraft(nextDraft);

    if (mode === 'product' && nextPhotos.length === 0) {
      setReadyToApply(false);
      setMissingFields((prev) =>
        prev.includes('Product Photo') ? prev : [...prev, 'Product Photo']
      );
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleReset = () => {
    if (isBusy) return;
    setMessages([{ role: 'assistant', content: meta.openingPrompt }]);
    setInput('');
    setDraft({});
    setUploadedPhotos([]);
    setQuickReplies(meta.starterSuggestions);
    setMissingFields([]);
    setReadyToApply(false);
    setErrorMsg(null);
    inputRef.current?.focus();
  };

  const handleApplyToForm = () => {
    if (isBusy) return;
    onApplyDraft(buildFinalDraft());
    onClose();
  };

  const handlePublishNow = async () => {
    if (!onPublishDraft || isBusy) return;
    setErrorMsg(null);
    setPublishing(true);
    try {
      await onPublishDraft(buildFinalDraft());
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save right now. Please try again.'
      );
    } finally {
      setPublishing(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !isBusy && onClose()}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.99 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-4xl bg-[#FAF9F7] border border-[#DCD5CA] shadow-2xl flex flex-col max-h-[92dvh] sm:h-[660px] overflow-hidden"
          >
            {/* Hidden file input for in-chat product photo uploads */}
            {canAttachPhotos && (
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => void handlePhotoSelect(e)}
                className="hidden"
              />
            )}

            {/* Modal Header */}
            <div className="bg-white px-5 py-4 border-b border-[#E7E3DC] flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9E1B32] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{meta.eyebrow}</span>
                </p>
                <h2 className="font-editorial text-2xl font-semibold text-[#171514] leading-tight mt-0.5">
                  {meta.title}
                </h2>
                <p className="text-xs text-[#57524C] mt-0.5">{meta.subtitle}</p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={isBusy}
                  title="Restart conversation"
                  className="min-h-[36px] px-2.5 border border-[#E7E3DC] hover:border-[#171514] text-xs text-[#57524C] hover:text-[#171514] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isBusy}
                  aria-label="Close Agent"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#57524C] hover:text-[#171514] cursor-pointer disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Split Workspace: Q&A Chat + Live Auto-Filled Fields */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
              {/* Left: Conversational Q&A */}
              <div className="lg:col-span-7 flex flex-col min-h-0 bg-[#FAF9F7] border-b lg:border-b-0 lg:border-r border-[#E7E3DC]">
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
                  {messages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] px-3.5 py-2.5 text-sm leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-[#171514] text-white'
                            : 'bg-white border border-[#E7E3DC] text-[#171514]'
                        }`}
                      >
                        {msg.role === 'assistant' && (
                          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9E1B32] mb-1">
                            D-Zone Agent
                          </p>
                        )}
                        <p className="whitespace-pre-wrap">{msg.content}</p>

                        {msg.photoPreviews && msg.photoPreviews.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {msg.photoPreviews.map((src, pIdx) => (
                              <img
                                key={pIdx}
                                src={src}
                                alt={`Uploaded product ${pIdx + 1}`}
                                className="w-16 h-16 object-cover border border-white/25"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {uploadingPhoto && (
                    <div className="flex justify-end">
                      <div className="bg-[#171514] text-white px-3.5 py-2 text-xs inline-flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Compressing &amp; attaching photo...</span>
                      </div>
                    </div>
                  )}

                  {loading && (
                    <div className="flex justify-start">
                      <div className="bg-white border border-[#E7E3DC] px-3.5 py-2.5 text-xs text-[#57524C] inline-flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#9E1B32]" />
                        <span>Categorizing &amp; updating fields...</span>
                      </div>
                    </div>
                  )}

                  {/* In-chat direct publish action card when everything is collected */}
                  {readyToApply && !isBusy && onPublishDraft && (
                    <div className="bg-[#F2FAF5] border border-emerald-200 p-3.5 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                        <Check className="w-4 h-4 shrink-0" />
                        <span>{meta.readyBannerTitle}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handlePublishNow()}
                          className="gloss-btn min-h-[40px] px-4 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{meta.publishLabel}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleApplyToForm}
                          className="min-h-[40px] px-3.5 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#171514] cursor-pointer"
                        >
                          {meta.applyLabel}
                        </button>
                      </div>
                    </div>
                  )}

                  {errorMsg && (
                    <div className="bg-[#FDF2F2] border border-[#F5C2C7] p-3 text-xs text-[#9E1B32] flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div ref={scrollEndRef} />
                </div>

                {/* Inline photo attachment prompt right inside the chat when photo is needed */}
                {needsPhotoNow && !isBusy && (
                  <div className="mx-4 mb-2 px-3 py-2 bg-[#FDF7F8] border border-[#E7C6CC] flex items-center justify-between gap-2">
                    <span className="text-xs text-[#7D1427] font-medium">
                      Attach at least 1 real product photo right here to finish.
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[34px] px-3 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Attach Photo</span>
                    </button>
                  </div>
                )}

                {/* Clickable Quick Replies */}
                {!isBusy && quickReplies.length > 0 && (
                  <div className="px-4 pb-2 flex flex-wrap gap-1.5">
                    {quickReplies.map((reply) => (
                      <button
                        key={reply}
                        type="button"
                        onClick={() => void sendMessage(reply)}
                        className="px-2.5 py-1.5 bg-white border border-[#DCD5CA] hover:border-[#9E1B32] hover:text-[#9E1B32] text-xs text-[#4A453F] transition-colors cursor-pointer"
                      >
                        {reply}
                      </button>
                    ))}
                  </div>
                )}

                {/* Chat Composer */}
                <form
                  onSubmit={handleSubmit}
                  className="p-3 sm:p-4 bg-white border-t border-[#E7E3DC] flex items-center gap-2 shrink-0"
                >
                  {canAttachPhotos && (
                    <button
                      type="button"
                      disabled={isBusy || uploadedPhotos.length >= MAX_AGENT_PHOTOS}
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach product photo right in chat"
                      className={`min-h-[44px] px-3 border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-45 ${
                        needsPhotoNow
                          ? 'border-[#9E1B32] bg-[#FDF7F8] text-[#9E1B32] hover:bg-[#9E1B32] hover:text-white'
                          : 'border-[#DCD5CA] bg-white text-[#4A453F] hover:border-[#171514] hover:text-[#171514]'
                      }`}
                    >
                      <ImagePlus className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline">
                        {uploadedPhotos.length > 0
                          ? `Photo (${uploadedPhotos.length}/${MAX_AGENT_PHOTOS})`
                          : 'Photo'}
                      </span>
                    </button>
                  )}

                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    disabled={isBusy}
                    placeholder={
                      needsPhotoNow
                        ? 'Attach a photo or type a message...'
                        : mode === 'product'
                          ? 'Describe product or paste Instagram / product link...'
                          : 'Type your answer or paste a link...'
                    }
                    className="flex-1 min-w-0 min-h-[44px] px-3.5 border border-[#DCD5CA] text-sm text-[#171514] focus:outline-none focus:border-[#171514] disabled:bg-[#FAF9F7]"
                  />
                  <button
                    type="submit"
                    disabled={isBusy || !input.trim()}
                    aria-label="Send answer"
                    className="gloss-btn min-h-[44px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>
              </div>

              {/* Right: Live Auto-Categorized & Extracted Fields Preview */}
              <div className="lg:col-span-5 bg-white flex flex-col min-h-0">
                <div className="px-4 py-3 border-b border-[#EFECE6] flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#171514]">
                    Auto-Filled Fields
                  </span>
                  {readyToApply ? (
                    <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      Ready to Publish
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#6A625A] tabular-nums">
                      {previewRows.length + (uploadedPhotos.length > 0 ? 1 : 0)} captured
                    </span>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                  {/* Attached Product Photos Preview */}
                  {canAttachPhotos && (
                    <div className="p-2.5 border border-[#EFECE6] bg-[#FAF9F7]">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <p className="text-[10px] uppercase tracking-wider text-[#6A625A] font-medium">
                          Product Photos ({uploadedPhotos.length}/{MAX_AGENT_PHOTOS})
                        </p>
                        {uploadedPhotos.length < MAX_AGENT_PHOTOS && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => fileInputRef.current?.click()}
                            className="text-[11px] font-medium text-[#9E1B32] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <ImagePlus className="w-3 h-3" />
                            <span>Add</span>
                          </button>
                        )}
                      </div>

                      {uploadedPhotos.length === 0 ? (
                        <p className="text-[11px] text-[#8A8178]">
                          No photo attached yet — tap Photo in the chat below.
                        </p>
                      ) : (
                        <div className="grid grid-cols-3 gap-2">
                          {uploadedPhotos.map((photo, idx) => (
                            <div
                              key={photo.imageRef}
                              className="relative aspect-square border border-[#DCD5CA] bg-white overflow-hidden group"
                            >
                              <img
                                src={photo.previewDataUrl}
                                alt={`Product photo ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRemovePhoto(idx)}
                                aria-label="Remove photo"
                                className="absolute top-1 right-1 w-6 h-6 bg-[#171514]/80 hover:bg-[#9E1B32] text-white flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {previewRows.length === 0 ? (
                    <div className="py-5 text-center text-xs text-[#6A625A] leading-relaxed">
                      Answer the Agent&apos;s questions on the left and watch your category and
                      required fields fill in automatically here.
                    </div>
                  ) : (
                    previewRows.map((row) => (
                      <div
                        key={row.label}
                        className={`p-2.5 border text-xs ${
                          row.highlight
                            ? 'bg-[#FDF7F8] border-[#E7C6CC]'
                            : 'bg-[#FAF9F7] border-[#EFECE6]'
                        }`}
                      >
                        <p className="text-[10px] uppercase tracking-wider text-[#6A625A] font-medium">
                          {row.label}
                        </p>
                        <p
                          className={`mt-0.5 leading-snug break-words ${
                            row.highlight
                              ? 'font-semibold text-[#9E1B32]'
                              : 'font-medium text-[#171514]'
                          }`}
                        >
                          {row.value}
                        </p>
                      </div>
                    ))
                  )}

                  {missingFields.length > 0 && !readyToApply && (
                    <div className="pt-2 border-t border-[#EFECE6]">
                      <p className="text-[10px] uppercase tracking-wider text-[#8A8178] font-semibold mb-1.5">
                        Still Needed
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {missingFields.map((field) => (
                          <span
                            key={field}
                            className="px-2 py-0.5 bg-[#FAF9F7] border border-[#E7E3DC] text-[11px] text-[#57524C]"
                          >
                            {field}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Footer Actions */}
                <div className="p-4 border-t border-[#EFECE6] bg-[#FAF9F7] space-y-2 shrink-0">
                  {onPublishDraft && readyToApply ? (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePublishNow()}
                        className="gloss-btn w-full min-h-[44px] px-4 bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45"
                      >
                        {publishing ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{meta.publishingLabel}</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4" />
                            <span>{meta.publishLabel}</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleApplyToForm}
                        className="w-full min-h-[38px] px-3 bg-white border border-[#DCD5CA] hover:border-[#171514] text-xs font-medium text-[#4A453F] hover:text-[#171514] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                      >
                        <span>{meta.applyLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!hasAnyFields || isBusy}
                      onClick={handleApplyToForm}
                      className="w-full min-h-[44px] px-4 bg-[#171514] hover:bg-[#9E1B32] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span>{meta.applyLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <p className="text-[11px] text-[#6A625A] text-center">{meta.footerNote}</p>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
