import { Download, Eye, FileText, Paperclip, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchSupportAttachmentBlobUrl } from '../lib/supportClient';
import type { SupportAttachment } from '../types';

interface SupportAttachmentViewerProps {
  attachments: SupportAttachment[];
  compact?: boolean;
}

export function SupportAttachmentViewer({
  attachments,
  compact = false,
}: SupportAttachmentViewerProps) {
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [lightboxAtt, setLightboxAtt] = useState<SupportAttachment | null>(null);

  const idsKey = attachments.map((a) => a.attachmentId).join(',');

  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    async function loadAll() {
      for (const att of attachments) {
        try {
          const url = await fetchSupportAttachmentBlobUrl(att.attachmentId);
          if (!active) {
            URL.revokeObjectURL(url);
            return;
          }
          createdUrls.push(url);
          setBlobUrls((prev) => ({ ...prev, [att.attachmentId]: url }));
        } catch {
          if (active) {
            setFailedIds((prev) => ({ ...prev, [att.attachmentId]: true }));
          }
        }
      }
    }

    if (attachments.length > 0) {
      void loadAll();
    }

    return () => {
      active = false;
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, [idsKey]);

  if (!attachments || attachments.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#57524C] inline-flex items-center gap-1.5">
        <Paperclip className="w-3.5 h-3.5 text-[#9E1B32]" />
        Attached Item List / Prescription ({attachments.length})
      </p>

      <div className={`grid ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'} gap-2.5`}>
        {attachments.map((att) => {
          const isImage = att.mimeType.startsWith('image/');
          const url = blobUrls[att.attachmentId];
          const failed = failedIds[att.attachmentId];
          const sizeKb = Math.max(1, Math.round(att.sizeBytes / 1024));

          return (
            <div
              key={att.attachmentId}
              className="border border-[#E7E3DC] bg-white overflow-hidden flex flex-col"
            >
              {isImage ? (
                <button
                  type="button"
                  disabled={!url}
                  onClick={() => setLightboxAtt(att)}
                  className="relative aspect-[4/3] bg-[#F4F0EA] overflow-hidden group cursor-pointer disabled:cursor-default"
                >
                  {url ? (
                    <>
                      <img
                        src={url}
                        alt={att.fileName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                        <Eye className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] text-[#78716A] flex items-center justify-center h-full">
                      {failed ? 'Unavailable' : 'Loading preview...'}
                    </span>
                  )}
                </button>
              ) : (
                <div className="aspect-[4/3] bg-[#FAF9F7] flex flex-col items-center justify-center p-3 text-center">
                  <FileText className="w-7 h-7 text-[#9E1B32] mb-1" />
                  <span className="text-[10px] font-mono uppercase text-[#57524C]">
                    {att.mimeType === 'application/pdf' ? 'PDF Document' : 'Text List'}
                  </span>
                </div>
              )}

              <div className="px-2.5 py-2 border-t border-[#EFECE6] flex items-center justify-between gap-2 text-[11px]">
                <div className="min-w-0">
                  <p className="font-medium text-[#171514] truncate">{att.fileName}</p>
                  <p className="text-[10px] font-mono tabular-nums text-[#78716A]">{sizeKb} KB</p>
                </div>
                {url && (
                  <a
                    href={url}
                    download={att.fileName}
                    className="p-1 text-[#57524C] hover:text-[#9E1B32] shrink-0"
                    title="Download attachment"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Full-size Inspection Lightbox */}
      {lightboxAtt && blobUrls[lightboxAtt.attachmentId] && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxAtt(null)}
        >
          <div
            className="bg-white max-w-4xl w-full max-h-[90vh] flex flex-col border border-[#E7E3DC]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#E7E3DC] flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-[#171514] truncate">{lightboxAtt.fileName}</p>
              <div className="flex items-center gap-2">
                <a
                  href={blobUrls[lightboxAtt.attachmentId]}
                  download={lightboxAtt.fileName}
                  className="px-3 py-1.5 border border-[#D8D1C5] text-xs font-semibold text-[#171514] hover:bg-[#FAF9F7] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxAtt(null)}
                  className="p-1.5 text-[#57524C] hover:text-[#171514] cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-[#171514]">
              <img
                src={blobUrls[lightboxAtt.attachmentId]}
                alt={lightboxAtt.fileName}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
