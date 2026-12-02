// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Offer the manuscript's file formats from one Download control.
 * Scope: Accessible format selection and options passed to the existing download request.
 * Does NOT belong: Export generation or changes to a manuscript.
 */
import { Download } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { closeOnly, Dialog } from '@/components/ui/Dialog';
import { Checkbox } from '@/components/ui/Field';
import { Popover } from '@/components/ui/Menu';
import type { ManuscriptExport, ManuscriptFormat } from './manuscriptData';

const FORMATS: Array<{ value: ManuscriptFormat; label: string }> = [
  { value: 'docx', label: 'Word (.docx)' },
  { value: 'md', label: 'Markdown (.md)' },
  { value: 'epub', label: 'EPUB (.epub)' },
  { value: 'html', label: 'Web page (.html)' },
  { value: 'txt', label: 'Plain text (.txt)' },
];

function DownloadOptions({
  format,
  disabled,
  onClose,
  onDownload,
}: Readonly<{
  format: (typeof FORMATS)[number];
  disabled: boolean;
  onClose: () => void;
  onDownload: (options: ManuscriptExport) => void;
}>) {
  const [options, setOptions] = useState<ManuscriptExport>({
    format: format.value,
    title_page: true,
    include_author: true,
    contents: false,
    chapter_breaks: true,
  });
  const change = (key: Exclude<keyof ManuscriptExport, 'format'>, value: boolean) =>
    setOptions({ ...options, [key]: value });
  const printedPages = options.format === 'html' || options.format === 'docx';
  return (
    <Dialog
      open
      title={'Download ' + format.label}
      onOpenChange={closeOnly(onClose)}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={disabled}
            onClick={() => {
              onDownload(options);
              onClose();
            }}
          >
            Download file
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Checkbox
          checked={options.title_page}
          onCheckedChange={(value) => change('title_page', value)}
          label={printedPages ? 'Include a title page' : 'Include the title'}
        />
        <Checkbox
          checked={options.include_author}
          onCheckedChange={(value) => change('include_author', value)}
          label="Include the author’s name"
        />
        <Checkbox
          checked={options.contents}
          onCheckedChange={(value) => change('contents', value)}
          label="Include a table of contents"
        />
        {printedPages ? (
          <Checkbox
            checked={options.chapter_breaks}
            onCheckedChange={(value) => change('chapter_breaks', value)}
            label="Start chapters on a new page"
          />
        ) : null}
      </div>
    </Dialog>
  );
}

export function ManuscriptDownload({
  disabled,
  loading,
  onDownload,
}: Readonly<{
  disabled: boolean;
  loading: boolean;
  onDownload: (options: ManuscriptExport) => void;
}>) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<(typeof FORMATS)[number] | null>(null);
  return (
    <>
      <Popover
        label="Download format"
        open={open}
        onOpenChange={setOpen}
        align="start"
        side="bottom"
        trigger={
          <Button icon={<Download size={16} />} disabled={disabled} loading={loading}>
            Download
          </Button>
        }
      >
        <div className="flex min-w-40 flex-col">
          {FORMATS.map((item) => (
            <Button
              key={item.value}
              variant="ghost"
              size="sm"
              className="justify-start"
              onClick={() => {
                setOpen(false);
                setFormat(item);
              }}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </Popover>
      {format ? (
        <DownloadOptions
          format={format}
          disabled={disabled}
          onClose={() => setFormat(null)}
          onDownload={onDownload}
        />
      ) : null}
    </>
  );
}
