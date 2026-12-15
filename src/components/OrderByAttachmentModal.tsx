import {
  CheckCircle2,
  FileText,
  HeartPulse,
  Paperclip,
  PhoneCall,
  ShoppingBasket,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createSupportTicket, type UploadAttachmentPayload } from '../lib/supportClient';
import type { PaymentMethod, SupportTicket, UserProfile } from '../types';

interface OrderByAttachmentModalProps {
  isOpen: boolean;
  initialDesk: 'medicines' | 'kirana';
  userProfile: UserProfile | null;
  isSignedIn: boolean;
  onClose: () => void;
  onRequireAuth: () => void;
  onCreated: (ticket: SupportTicket) => void;
  onNotify: (message: string) => void;
}

const ACCEPTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

async function compressImageIfNeeded(file: File): Promise<UploadAttachmentPayload> {
  if (!file.type.startsWith('image/')) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read attached file.'));
      reader.readAsDataURL(file);
    });
    return { fileName: file.name, mimeType: file.type, dataUrl };
  }

  // Compress/resize large camera photos to <= 1600px JPEG so prescriptions stay crystal clear and < 2MB
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read image.'));
    reader.readAsDataURL(file);
  });

  return await new Promise<UploadAttachmentPayload>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ fileName: file.name, mimeType: file.type, dataUrl: rawDataUrl });
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const jpegUrl = canvas.toDataURL('image/jpeg', 0.85);
      resolve({
        fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg',
        mimeType: 'image/jpeg',
        dataUrl: jpegUrl,
      });
    };
    img.onerror = () => resolve({ fileName: file.name, mimeType: file.type, dataUrl: rawDataUrl });
    img.src = rawDataUrl;
  });
}

const DRAFT_STORAGE_KEY = 'dzone_attachment_order_draft_v1';

interface AttachmentOrderDraft {
  desk: 'medicines' | 'kirana';
  priority: 'urgent' | 'high';
  attachments: UploadAttachmentPayload[];
  notes: string;
  phone: string;
  addressLine: string;
  city: string;
  postalCode: string;
  preferredPayment: PaymentMethod;
}

function readSavedDraft(): Partial<AttachmentOrderDraft> | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<AttachmentOrderDraft>) : null;
  } catch {
    return null;
  }
}

function writeSavedDraft(draft: AttachmentOrderDraft): void {
  try {
    window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // If large image attachments exceed sessionStorage quota, preserve text fields at minimum
    try {
      window.sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ ...draft, attachments: [] })
      );
    } catch {
      // Ignore storage quota errors
    }
  }
}

function clearSavedDraft(): void {
  try {
    window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function OrderByAttachmentModal({
  isOpen,
  initialDesk,
  userProfile,
  isSignedIn,
  onClose,
  onRequireAuth,
  onCreated,
  onNotify,
}: OrderByAttachmentModalProps) {
  const initialDraft = readSavedDraft();
  const [desk, setDesk] = useState<'medicines' | 'kirana'>(
    initialDraft?.desk === 'medicines' || initialDraft?.desk === 'kirana'
      ? initialDraft.desk
      : initialDesk
  );
  const [priority, setPriority] = useState<'urgent' | 'high'>(
    initialDraft?.priority === 'urgent' ? 'urgent' : 'high'
  );
  const [attachments, setAttachments] = useState<UploadAttachmentPayload[]>(
    Array.isArray(initialDraft?.attachments) ? initialDraft.attachments : []
  );
  const [notes, setNotes] = useState(typeof initialDraft?.notes === 'string' ? initialDraft.notes : '');
  const [phone, setPhone] = useState(
    (typeof initialDraft?.phone === 'string' && initialDraft.phone) || userProfile?.phone || ''
  );
  const [addressLine, setAddressLine] = useState(
    (typeof initialDraft?.addressLine === 'string' && initialDraft.addressLine) ||
      userProfile?.addressLine ||
      ''
  );
  const [city, setCity] = useState(
    (typeof initialDraft?.city === 'string' && initialDraft.city) || userProfile?.city || ''
  );
  const [postalCode, setPostalCode] = useState(
    (typeof initialDraft?.postalCode === 'string' && initialDraft.postalCode) ||
      userProfile?.postalCode ||
      ''
  );
  const [preferredPayment, setPreferredPayment] = useState<PaymentMethod>(
    initialDraft?.preferredPayment === 'UPI' || initialDraft?.preferredPayment === 'CARD'
      ? initialDraft.preferredPayment
      : 'COD'
  );
  const [submitting, setSubmitting] = useState(false);
  const [createdTicket, setCreatedTicket] = useState<SupportTicket | null>(null);
  const [restoredAfterAuth, setRestoredAfterAuth] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasSignedInRef = useRef<boolean>(isSignedIn);

  // Sync draft to sessionStorage whenever fields or attachments change
  useEffect(() => {
    const hasDraftContent =
      attachments.length > 0 ||
      notes.trim().length > 0 ||
      phone.trim().length > 0 ||
      addressLine.trim().length > 0 ||
      city.trim().length > 0 ||
      postalCode.trim().length > 0;
    if (hasDraftContent) {
      writeSavedDraft({
        desk,
        priority,
        attachments,
        notes,
        phone,
        addressLine,
        city,
        postalCode,
        preferredPayment,
      });
    }
  }, [desk, priority, attachments, notes, phone, addressLine, city, postalCode, preferredPayment]);

  // Detect transition from guest -> signed-in so we can confirm draft restoration clearly
  useEffect(() => {
    if (!wasSignedInRef.current && isSignedIn) {
      if (attachments.length > 0 || notes.trim().length > 0 || addressLine.trim().length > 0) {
        setRestoredAfterAuth(true);
      }
    }
    wasSignedInRef.current = isSignedIn;
  }, [isSignedIn, attachments.length, notes, addressLine]);

  useEffect(() => {
    if (isOpen) {
      // Only override desk from trigger button if the user doesn't have an active unsent draft
      if (attachments.length === 0 && !notes.trim()) {
        setDesk(initialDesk);
      }
      setCreatedTicket(null);
      if (userProfile) {
        setPhone((p) => p || userProfile.phone || '');
        setAddressLine((a) => a || userProfile.addressLine || '');
        setCity((c) => c || userProfile.city || '');
        setPostalCode((z) => z || userProfile.postalCode || '');
      }
    }
  }, [isOpen, initialDesk, userProfile]);

  if (!isOpen) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remaining = Math.max(0, 4 - attachments.length);
    if (remaining === 0) {
      onNotify('You can attach up to 4 files per order list.');
      return;
    }

    const added: UploadAttachmentPayload[] = [];
    for (const file of files.slice(0, remaining)) {
      if (!ACCEPTED_MIME_TYPES.has(file.type.toLowerCase())) {
        onNotify(`Skipped "${file.name}" — please upload JPG, PNG, WebP, PDF, or TXT files.`);
        continue;
      }
      if (!file.type.startsWith('image/') && file.size > 2 * 1024 * 1024) {
        onNotify(`Skipped "${file.name}" — PDF/TXT files must be under 2 MB.`);
        continue;
      }
      try {
        const processed = await compressImageIfNeeded(file);
        added.push(processed);
      } catch {
        onNotify(`Could not read "${file.name}".`);
      }
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added].slice(0, 4));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (attachments.length === 0) {
      onNotify('Please attach at least one photo or file of your prescription / item list.');
      return;
    }
    if (phone.trim().length < 6) {
      onNotify('Please enter your phone number so our specialist can call to confirm.');
      return;
    }
    if (addressLine.trim().length < 4 || city.trim().length < 2) {
      onNotify('Please enter your delivery address and city.');
      return;
    }

    setSubmitting(true);
    try {
      const isMed = desk === 'medicines';
      const subject = isMed
        ? `Medicine Prescription Order (${attachments.length} file${attachments.length > 1 ? 's' : ''})`
        : `Kirana Item List Order (${attachments.length} file${attachments.length > 1 ? 's' : ''})`;
      const description =
        notes.trim().length >= 10
          ? notes.trim()
          : isMed
            ? `Uploaded medicine prescription/list (${attachments.map((a) => a.fileName).join(', ')}). Please call me on ${phone.trim()} to confirm items and place the order.`
            : `Uploaded kirana/grocery item list (${attachments.map((a) => a.fileName).join(', ')}). Please call me on ${phone.trim()} to confirm quantities and place the order.`;

      const ticket = await createSupportTicket({
        category: isMed ? 'Medicine Prescription Order' : 'Kirana Item List Order',
        orderDesk: desk,
        priority,
        subject,
        description,
        customerPhone: phone.trim(),
        attachments,
        deliveryDetails: {
          phone: phone.trim(),
          addressLine: addressLine.trim(),
          city: city.trim(),
          postalCode: postalCode.trim(),
          preferredPayment,
        },
      });

      setCreatedTicket(ticket);
      setAttachments([]);
      setNotes('');
      setRestoredAfterAuth(false);
      clearSavedDraft();
      onNotify(
        `Sent to ${ticket.routedDeskLabel || 'Support Desk'} (${ticket.ticketNumber}). Our specialist will call you to confirm.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit your order list.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E7E3DC] w-full max-w-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E7E3DC] flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9E1B32]">
              Assisted Order by Attachment
            </p>
            <h2 className="font-editorial text-2xl text-[#171514] mt-0.5">
              Upload Medicine Prescription or Kirana List
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-[#57524C] hover:text-[#171514] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdTicket ? (
          <div className="p-6 sm:p-8 text-center space-y-4">
            <CheckCircle2 className="w-11 h-11 text-[#16A34A] mx-auto" />
            <div>
              <p className="font-mono text-xs font-bold text-[#9E1B32] tabular-nums">
                {createdTicket.ticketNumber} · {createdTicket.routedDeskLabel}
              </p>
              <h3 className="font-editorial text-2xl text-[#171514] mt-1">
                List Routed to Support Specialist
              </h3>
              <p className="text-sm text-[#57524C] mt-2 max-w-md mx-auto">
                {createdTicket.assignedToName
                  ? `Assigned to ${createdTicket.assignedToName}. `
                  : ''}
                Our specialist will review your attached list, call you on{' '}
                <strong className="text-[#171514]">{createdTicket.customerPhone}</strong> to confirm
                items &amp; pricing, and place your order directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 min-h-[42px] border border-[#D8D1C5] text-xs font-semibold text-[#171514] cursor-pointer"
              >
                Continue Shopping
              </button>
              <button
                type="button"
                onClick={() => {
                  onCreated(createdTicket);
                  onClose();
                }}
                className="px-5 min-h-[42px] bg-[#171514] hover:bg-[#9E1B32] text-white text-xs font-semibold uppercase tracking-[0.12em] cursor-pointer"
              >
                Track Request in Support
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5">
            {restoredAfterAuth && isSignedIn && (
              <div className="p-3 bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-[#166534] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
                <span>
                  Signed in! Your uploaded list and delivery details are preserved below — click{' '}
                  <strong>Submit List &amp; Request Call</strong> to finish.
                </span>
              </div>
            )}
            {/* Step 1: Select Desk (Medicines vs Kirana) */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDesk('medicines')}
                className={`p-3.5 border text-left transition-colors cursor-pointer ${
                  desk === 'medicines'
                    ? 'border-[#9E1B32] bg-[#FAF6F0]'
                    : 'border-[#E7E3DC] bg-white hover:bg-[#FAF9F7]'
                }`}
              >
                <div className="flex items-center gap-2 text-[#9E1B32]">
                  <HeartPulse className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-[0.1em]">Medicines</span>
                </div>
                <p className="text-xs text-[#57524C] mt-1">
                  Doctor prescription or tablet list · Routes to Pharmacy Desk
                </p>
              </button>

              <button
                type="button"
                onClick={() => setDesk('kirana')}
                className={`p-3.5 border text-left transition-colors cursor-pointer ${
                  desk === 'kirana'
                    ? 'border-[#9E1B32] bg-[#FAF6F0]'
                    : 'border-[#E7E3DC] bg-white hover:bg-[#FAF9F7]'
                }`}
              >
                <div className="flex items-center gap-2 text-[#171514]">
                  <ShoppingBasket className="w-4 h-4 shrink-0 text-[#9E1B32]" />
                  <span className="text-xs font-bold uppercase tracking-[0.1em]">Kirana &amp; Groceries</span>
                </div>
                <p className="text-xs text-[#57524C] mt-1">
                  Handwritten grocery list or photo · Routes to Kirana Desk
                </p>
              </button>
            </div>

            {/* Step 2: File Attachment Dropzone */}
            <div className="space-y-2.5">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C]">
                Attach {desk === 'medicines' ? 'Prescription / Medicine List' : 'Kirana Item List'} *
                (Up to 4 files · Photo, PDF, or Text)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf,text/plain"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full border border-dashed border-[#B8AEA0] hover:border-[#9E1B32] bg-[#FAF9F7] hover:bg-[#FAF6F0] p-5 text-center transition-colors cursor-pointer"
              >
                <Upload className="w-6 h-6 text-[#9E1B32] mx-auto mb-1.5" />
                <p className="text-sm font-semibold text-[#171514]">
                  Click to attach photo of your {desk === 'medicines' ? 'prescription' : 'kirana list'}
                </p>
                <p className="text-xs text-[#57524C] mt-0.5">
                  Supports JPG, PNG, WebP, PDF, or TXT · Max 4 files
                </p>
              </button>

              {attachments.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {attachments.map((att, idx) => (
                    <div
                      key={`${att.fileName}-${idx}`}
                      className="relative border border-[#E7E3DC] bg-white overflow-hidden"
                    >
                      {att.mimeType.startsWith('image/') ? (
                        <img
                          src={att.dataUrl}
                          alt={att.fileName}
                          className="w-full aspect-square object-cover"
                        />
                      ) : (
                        <div className="w-full aspect-square bg-[#FAF9F7] flex flex-col items-center justify-center p-2">
                          <FileText className="w-6 h-6 text-[#9E1B32]" />
                          <span className="text-[10px] text-[#57524C] mt-1 truncate w-full text-center">
                            {att.fileName}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove attachment"
                        className="absolute top-1.5 right-1.5 w-6 h-6 bg-[#171514]/85 text-white flex items-center justify-center hover:bg-[#9E1B32] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Step 3: Callback Phone & Delivery Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Phone Number for Confirmation Call *
                </label>
                <input
                  type="tel"
                  required
                  minLength={6}
                  maxLength={24}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full h-10 px-3 border border-[#D8D1C5] text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Callback Urgency
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as 'urgent' | 'high')}
                  className="w-full h-10 px-3 border border-[#D8D1C5] bg-white text-sm"
                >
                  <option value="urgent">Urgent — 15 min callback SLA</option>
                  <option value="high">Standard — 1 hour callback SLA</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Delivery Address *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={200}
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="Flat / House No., Street, Landmark"
                  className="w-full h-10 px-3 border border-[#D8D1C5] text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  City *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="w-full h-10 px-3 border border-[#D8D1C5] text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                    PIN Code
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="500001"
                    className="w-full h-10 px-3 border border-[#D8D1C5] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={preferredPayment}
                    onChange={(e) => setPreferredPayment(e.target.value as PaymentMethod)}
                    className="w-full h-10 px-2.5 border border-[#D8D1C5] bg-white text-sm"
                  >
                    <option value="COD">Cash on Delivery</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">Card</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[#57524C] mb-1">
                  Additional Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    desk === 'medicines'
                      ? 'Mention generic preferences, quantities (e.g., 10 days dose), or best time to call...'
                      : 'Mention brand preference, pack weights, or any items to add along with the attached list...'
                  }
                  className="w-full p-2.5 border border-[#D8D1C5] text-sm"
                />
              </div>
            </div>

            {/* Process Notice */}
            <div className="p-3.5 bg-[#FAF9F7] border border-[#E7E3DC] flex items-start gap-2.5 text-xs text-[#57524C]">
              <PhoneCall className="w-4 h-4 text-[#9E1B32] shrink-0 mt-0.5" />
              <p>
                <strong className="text-[#171514]">How it works:</strong> Your list routes
                immediately to our{' '}
                {desk === 'medicines' ? 'Pharmacy & Medicines Desk' : 'Kirana & Groceries Desk'}.
                Our specialist will call you to confirm every item and final amount, then place the
                order from support so you can track delivery live in <strong>Orders</strong>.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 min-h-[42px] border border-[#D8D1C5] text-xs font-semibold text-[#57524C] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 min-h-[42px] bg-[#9E1B32] hover:bg-[#7D1427] text-white text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Paperclip className="w-3.5 h-3.5" />
                {submitting
                  ? 'Routing to Specialist...'
                  : isSignedIn
                    ? 'Submit List & Request Call'
                    : 'Sign In to Submit List'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
