// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify GitHub reporting and recovery actions in the shared UI.
 * Scope: Blank bug forms, correlated redacted drafts and non-error statuses.
 * Does NOT belong: GitHub submission or network availability.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { expect, it, vi } from 'vitest';
import { reportError } from '@/lib/errorReports';
import { Banner } from './Feedback';
import { FailureBanner } from './RecoverableError';

it('keeps one stable ID, a redacted link and Retry on an unstructured error', async () => {
  const retry = vi.fn();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const banner = (privateText: string) => (
    <StrictMode>
      <Banner
        tone="error"
        action={
          <button type="button" onClick={retry}>
            Retry
          </button>
        }
      >
        {privateText}
      </Banner>
    </StrictMode>
  );
  try {
    const privateText = 'Private book title with an unexpected problem.';
    const { rerender } = render(banner(privateText));
    const alert = within(screen.getByRole('alert'));
    const link = alert.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
    const draft = new URL(link.href);
    const id = alert.getByText(/^TTS-[0-9a-f]{16}$/).textContent;
    expect(draft.origin + draft.pathname).toBe(
      'https://github.com/carsonmcrae/ttsnative/issues/new',
    );
    expect(draft.searchParams.get('template')).toBe('bug_report.yml');
    expect(draft.searchParams.get('diagnostics')).toBe(
      `Error ID: ${id}\nArea: runtime\nCode: unexpected`,
    );
    expect([...draft.searchParams.values()].join(' ')).not.toContain(privateText);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await userEvent.setup().click(alert.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalledOnce();

    rerender(banner('Another private message'));
    expect(alert.getByText(id)).toBeVisible();
    expect(link.href).toBe(draft.href);
    expect(log).toHaveBeenCalledExactlyOnceWith('[TTSNative] Operation failed', {
      id,
      source: 'runtime',
      code: 'unexpected',
    });
  } finally {
    log.mockRestore();
  }
});

it('keeps a validation alert free of error reporting when the caller opts out', () => {
  render(
    <Banner tone="error" report={false}>
      Choose a ZIP backup file.
    </Banner>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a ZIP backup file.');
  expect(screen.queryByRole('link', { name: 'Report on GitHub' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Error ID/)).not.toBeInTheDocument();
});

it('keeps the reference stable if a rejected operation returns a primitive', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const { rerender } = render(<FailureBanner error="Private failure text" />);
    const link = screen.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
    const href = link.href;
    rerender(<FailureBanner error="Private failure text" />);
    expect(link.href).toBe(href);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong.');
    expect(log).toHaveBeenCalledOnce();
    rerender(<FailureBanner error="A genuinely different primitive error" />);
    expect(link.href).not.toBe(href);
    expect(log).toHaveBeenCalledTimes(2);
  } finally {
    log.mockRestore();
  }
});

it('keeps one redacted draft with the existing error ID and Retry', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const failure = new Error('Private book title with an unexpected problem.');
    const report = reportError(failure, 'http', 'http_503', 'TTS-1234567890abcdef');
    render(
      <FailureBanner
        title="The operation failed"
        error={failure}
        action={<button type="button">Retry</button>}
      />,
    );
    const alert = within(screen.getByRole('alert'));
    const link = alert.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
    const draft = new URL(link.href);
    expect(alert.getByText(report.id)).toBeVisible();
    expect(alert.getByRole('button', { name: 'Retry' })).toBeVisible();
    expect(draft.searchParams.has('what')).toBe(false);
    expect(draft.searchParams.get('diagnostics')).toContain(report.id);
    expect(draft.searchParams.get('diagnostics')).toContain('Code: http_503');
    expect([...draft.searchParams.values()].join(' ')).not.toContain(failure.message);
    expect(log).toHaveBeenCalledOnce();
  } finally {
    log.mockRestore();
  }
});

it.each(['info', 'success', 'warning'] as const)(
  'leaves %s statuses without an issue link',
  (tone) => {
    render(<Banner tone={tone}>Status message</Banner>);
    expect(screen.getByRole('status')).toHaveTextContent('Status message');
    expect(screen.queryByRole('link', { name: 'Report on GitHub' })).not.toBeInTheDocument();
  },
);
