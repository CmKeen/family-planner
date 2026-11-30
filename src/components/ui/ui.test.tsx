// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@/actions/week', () => ({ voteAction: vi.fn(async () => {}) }));
vi.mock('@/actions/absences', () => ({ setAbsenceAction: vi.fn(async () => {}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { DishPhoto } from './DishPhoto';
import { VoteBar } from './VoteBar';
import { ReactionBar } from './ReactionBar';
import { MemberFaces } from './MemberFaces';
import { Badge } from './Badge';
import { BottomSheet } from './BottomSheet';

afterEach(cleanup);

const member = (name: string, color = '#B5562F') => ({ id: name, name, color });

describe('ui', () => {
  it('DishPhoto renders fallback with initial when url null', () => {
    const { container } = render(<DishPhoto url={null} name="couscous royal" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('C')).toBeTruthy();
  });

  it('DishPhoto renders the photo when present', () => {
    const { container } = render(<DishPhoto url="https://img/x.jpg" name="Tacos" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://img/x.jpg');
  });

  it('VoteBar pulses while meals are left and says "Tout est bon" when none are', () => {
    const deadline = new Date('2026-12-06T17:00:00Z');
    const { container, rerender } = render(<VoteBar deadlineAt={deadline} remaining={3} href="/semaine" />);
    expect(container.querySelector('[data-pulse]')).not.toBeNull();
    expect(screen.getByText(/Encore 3 repas à voir/)).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/semaine');
    rerender(<VoteBar deadlineAt={deadline} remaining={0} href="/semaine" />);
    expect(container.querySelector('[data-pulse]')).toBeNull();
    expect(screen.getByText('Tout est bon ✅')).toBeTruthy();
  });

  it('BottomSheet renders nothing when closed and a dialog when open', () => {
    const { rerender } = render(
      <BottomSheet open={false} onClose={() => {}} title="Mardi soir">
        <p>contenu</p>
      </BottomSheet>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(
      <BottomSheet open onClose={() => {}} title="Mardi soir">
        <p>contenu</p>
      </BottomSheet>,
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Mardi soir')).toBeTruthy();
  });

  it('ReactionBar disabled when week locked', () => {
    render(<ReactionBar mealId="m1" date="2026-12-07" slot="dinner" myVote={null} absent={false} disabled />);
    for (const label of ["J'aime", 'Bof']) {
      expect((screen.getByRole('button', { name: new RegExp(label) }) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('ReactionBar marks the current vote as pressed', () => {
    render(<ReactionBar mealId="m1" date="2026-12-07" slot="dinner" myVote="up" absent={false} disabled={false} />);
    expect(screen.getByRole('button', { name: /J'aime/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Bof/ }).getAttribute('aria-pressed')).toBe('false');
  });

  it('MemberFaces crosses out absent members and shows the reason', () => {
    render(
      <MemberFaces present={[member('Maman'), member('Papa')]} absent={[{ member: member('Léo'), note: 'Foot' }]} />,
    );
    expect(screen.getByText('Léo · Foot')).toBeTruthy();
    expect(screen.getByLabelText('Léo absent')).toBeTruthy();
  });

  it('Badge shows French labels', () => {
    render(<Badge kind="decouverte" />);
    expect(screen.getByText(/Découverte/)).toBeTruthy();
  });
});
