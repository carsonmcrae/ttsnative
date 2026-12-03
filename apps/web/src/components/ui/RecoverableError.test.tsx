// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Verify GitHub reporting and recovery actions in the shared UI.
 * Scope: Blank bug forms, correlated redacted drafts and non-error statuses.
 * Does NOT belong: GitHub submission or network availability.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { reportError } from '@/lib/errorReports';
import { Banner } from './Feedback';
import { FailureBanner } from './RecoverableError';

it('opens an empty bug form from an unstructured error and keeps the recovery action', async () => {
  const retry = vi.fn();
  render(
    <Banner
      tone="error"
      action={
        <button type="button" onClick={retry}>
          Retry
        </button>
      }
    >
      Private book title with an unexpected problem.
    </Banner>,
  );
  const alert = within(screen.getByRole('alert'));
  const link = alert.getByRole<HTMLAnchorElement>('link', { name: 'Report on GitHub' });
  expect(link).toHaveAttribute(
    'href',
    'https://github.com/carsonmcrae/ttsnative/issues/new?template=bug_report.yml',
  );
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(alert.queryByText(/Error ID/)).not.toBeInTheDocument();
  await userEvent.setup().click(alert.getByRole('button', { name: 'Retry' }));
  expect(retry).toHaveBeenCalledOnce();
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
    expect(draft.searchParams.get('what')).toContain(report.id);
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
