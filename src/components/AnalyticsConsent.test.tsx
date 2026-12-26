// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AnalyticsConsent from './AnalyticsConsent';
import { readConsent, setAnalyticsConsent } from '../lib/analytics';

vi.mock('../lib/analytics', () => ({
  analyticsConfigured: true,
  CONSENT_KEY: 'bingo-card-kit:analytics-consent',
  readConsent: vi.fn(),
  setAnalyticsConsent: vi.fn().mockResolvedValue(true),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('starts statistics for a new visitor without opening a prompt and keeps controls accessible', async () => {
  vi.mocked(readConsent).mockReturnValue(undefined);
  const user = userEvent.setup();
  render(<AnalyticsConsent />);
  expect(setAnalyticsConsent).toHaveBeenCalledWith(true, { persist: false });
  expect(screen.queryByRole('complementary')).toBeNull();
  await user.click(
    screen.getByRole('button', { name: 'Statistics preferences' }),
  );
  expect(
    screen.getByText('Statistics are currently on in this browser.'),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Turn off statistics' }));
  expect(setAnalyticsConsent).toHaveBeenLastCalledWith(false);
  expect(screen.queryByRole('complementary')).toBeNull();
  await user.click(
    screen.getByRole('button', { name: 'Statistics preferences' }),
  );
  expect(
    screen.getByText('Statistics are currently off in this browser.'),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Turn on statistics' }));
  expect(setAnalyticsConsent).toHaveBeenLastCalledWith(true);
});

it('honors an earlier opt-out and permits closing preferences without changing it', async () => {
  vi.mocked(readConsent).mockReturnValue(false);
  const user = userEvent.setup();
  render(<AnalyticsConsent />);
  expect(setAnalyticsConsent).toHaveBeenCalledWith(false, { persist: false });
  expect(screen.queryByRole('complementary')).toBeNull();
  await user.click(
    screen.getByRole('button', { name: 'Statistics preferences' }),
  );
  await user.click(screen.getByRole('button', { name: 'Close' }));
  expect(setAnalyticsConsent).toHaveBeenCalledTimes(1);
});

it('honors a withdrawal in another tab and checks again after history restoration', () => {
  vi.mocked(readConsent).mockReturnValue(true);
  const view = render(<AnalyticsConsent />);
  vi.mocked(readConsent).mockReturnValue(false);
  const withdraw = () => window.dispatchEvent(new StorageEvent('storage', {
    key: 'bingo-card-kit:analytics-consent', newValue: 'deny',
  }));
  act(() => { withdraw(); });
  expect(setAnalyticsConsent).toHaveBeenLastCalledWith(false, { persist: false });
  act(() => {
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  expect(setAnalyticsConsent).toHaveBeenCalledTimes(3);
  view.unmount();
  withdraw();
  expect(setAnalyticsConsent).toHaveBeenCalledTimes(3);
});
