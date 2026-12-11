import {
  SplitExpense,
  SplitItemAssignment,
  SplitShare
} from '../models/entities.js';

export interface WeightedAllocationInput {
  memberId: string;
  weight: number;
}

export interface DebtTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
}

export interface MemberPairBalance {
  memberId: string;
  /** Positive = they owe you; negative = you owe them. */
  netMinor: number;
}

/**
 * Splits a non-negative integer minor amount equally across members,
 * assigning any remainder cents/paise cleanly from the first member onward.
 */
export function allocateEqualMinor(
  totalMinor: number,
  memberIds: readonly string[]
): SplitShare[] {
  const uniqueIds = dedupeIds(memberIds);
  if (uniqueIds.length === 0) return [];
  const safeTotal = Math.max(0, Math.round(totalMinor));
  const base = Math.floor(safeTotal / uniqueIds.length);
  let remainder = safeTotal - base * uniqueIds.length;

  return uniqueIds.map((memberId) => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    return {
      memberId,
      owedMinor: base + extra
    };
  });
}

/**
 * Splits an integer minor total proportionally by positive weights (percentages or shares)
 * using largest-remainder allocation so outputs always sum exactly to totalMinor.
 */
export function allocateByWeightsMinor(
  totalMinor: number,
  entries: readonly WeightedAllocationInput[]
): SplitShare[] {
  const valid = entries.filter((e) => e.memberId && Number.isFinite(e.weight) && e.weight > 0);
  if (valid.length === 0) return [];

  const safeTotal = Math.max(0, Math.round(totalMinor));
  const totalWeight = valid.reduce((sum, e) => sum + e.weight, 0);
  if (totalWeight <= 0) {
    return allocateEqualMinor(
      safeTotal,
      valid.map((e) => e.memberId)
    );
  }

  const parts = valid.map((e, index) => {
    const exact = (safeTotal * e.weight) / totalWeight;
    const floorVal = Math.floor(exact);
    return {
      index,
      memberId: e.memberId,
      weight: e.weight,
      floorVal,
      frac: exact - floorVal
    };
  });

  let remaining = safeTotal - parts.reduce((sum, p) => sum + p.floorVal, 0);
  const byFrac = [...parts].sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (let i = 0; i < byFrac.length && remaining > 0; i++) {
    byFrac[i]!.floorVal += 1;
    remaining -= 1;
  }

  return parts.map((p) => ({
    memberId: p.memberId,
    owedMinor: p.floorVal,
    weightOrPercent: Math.round(p.weight * 100) / 100
  }));
}

/**
 * Allocates itemized receipt lines to participating members, and distributes any
 * leftover tax/fee/discount difference proportionally across participants.
 */
export function allocateItemizedMinor(
  totalMinor: number,
  items: readonly SplitItemAssignment[],
  fallbackMemberIds: readonly string[]
): SplitShare[] {
  const participantIds = new Set<string>(dedupeIds(fallbackMemberIds));
  const netByMember = new Map<string, number>();
  let itemsSum = 0;

  for (const item of items) {
    const assignees = dedupeIds(item.sharedByMemberIds);
    const itemAmount = Math.round(item.amountMinor);
    if (assignees.length === 0 || itemAmount === 0) continue;

    for (const id of assignees) {
      participantIds.add(id);
    }

    const sign = itemAmount < 0 ? -1 : 1;
    const allocated = allocateEqualMinor(Math.abs(itemAmount), assignees);
    for (const share of allocated) {
      netByMember.set(share.memberId, (netByMember.get(share.memberId) ?? 0) + sign * share.owedMinor);
    }
    itemsSum += itemAmount;
  }

  const orderedMembers = Array.from(participantIds);
  if (orderedMembers.length === 0) return [];

  const safeTotal = Math.max(0, Math.round(totalMinor));
  const diff = safeTotal - itemsSum;

  if (diff !== 0) {
    const positiveTotals = orderedMembers.map((memberId) => ({
      memberId,
      weight: Math.max(0, netByMember.get(memberId) ?? 0)
    }));
    const weightSum = positiveTotals.reduce((s, x) => s + x.weight, 0);
    const diffWeights =
      weightSum > 0
        ? positiveTotals
        : orderedMembers.map((memberId) => ({ memberId, weight: 1 }));

    const diffSign = diff < 0 ? -1 : 1;
    const diffAlloc = allocateByWeightsMinor(Math.abs(diff), diffWeights);
    for (const share of diffAlloc) {
      netByMember.set(share.memberId, (netByMember.get(share.memberId) ?? 0) + diffSign * share.owedMinor);
    }
  }

  return orderedMembers.map((memberId) => ({
    memberId,
    owedMinor: Math.max(0, Math.round(netByMember.get(memberId) ?? 0))
  }));
}

/**
 * Computes direct net balances between every pair of members across non-deleted expenses,
 * then applies greedy min-cash-flow simplification.
 */
export function computeSimplifiedDebts(
  expenses: readonly SplitExpense[]
): DebtTransfer[] {
  const netByMember = new Map<string, number>();

  for (const exp of expenses) {
    if (exp.deletedAt) continue;
    for (const p of exp.payers) {
      if (!p.memberId || p.paidMinor <= 0) continue;
      netByMember.set(p.memberId, (netByMember.get(p.memberId) ?? 0) + Math.round(p.paidMinor));
    }
    for (const s of exp.shares) {
      if (!s.memberId || s.owedMinor <= 0) continue;
      netByMember.set(s.memberId, (netByMember.get(s.memberId) ?? 0) - Math.round(s.owedMinor));
    }
  }

  const creditors: Array<{ memberId: string; amount: number }> = [];
  const debtors: Array<{ memberId: string; amount: number }> = [];

  for (const [memberId, net] of netByMember.entries()) {
    if (net > 0) {
      creditors.push({ memberId, amount: net });
    } else if (net < 0) {
      debtors.push({ memberId, amount: -net });
    }
  }

  creditors.sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));
  debtors.sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const transfers: DebtTransfer[] = [];
  let cIdx = 0;
  let dIdx = 0;

  while (cIdx < creditors.length && dIdx < debtors.length) {
    const creditor = creditors[cIdx]!;
    const debtor = debtors[dIdx]!;
    const transferMinor = Math.min(creditor.amount, debtor.amount);

    if (transferMinor > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountMinor: transferMinor
      });
    }

    creditor.amount -= transferMinor;
    debtor.amount -= transferMinor;
    if (creditor.amount <= 0) cIdx += 1;
    if (debtor.amount <= 0) dIdx += 1;
  }

  return transfers;
}

/**
 * Computes direct (non-simplified) net balances relative to selfMemberId across expenses.
 * Positive = friend owes self; negative = self owes friend.
 */
export function computePairwiseBalancesForSelf(
  expenses: readonly SplitExpense[],
  selfMemberId: string
): MemberPairBalance[] {
  const map = new Map<string, number>();

  for (const exp of expenses) {
    if (exp.deletedAt) continue;
    const totalPaid = exp.payers.reduce((s, p) => s + Math.max(0, Math.round(p.paidMinor)), 0);
    if (totalPaid <= 0) continue;

    // Distribute each share's claim across payers proportionally so multi-payer bills stay exact.
    for (const share of exp.shares) {
      if (!share.memberId || share.owedMinor <= 0) continue;
      const owed = Math.round(share.owedMinor);

      if (exp.payers.length === 1) {
        const payerId = exp.payers[0]!.memberId;
        if (payerId === share.memberId) continue;
        if (payerId === selfMemberId) {
          map.set(share.memberId, (map.get(share.memberId) ?? 0) + owed);
        } else if (share.memberId === selfMemberId) {
          map.set(payerId, (map.get(payerId) ?? 0) - owed);
        }
        continue;
      }

      const payerAlloc = allocateByWeightsMinor(
        owed,
        exp.payers.map((p) => ({ memberId: p.memberId, weight: p.paidMinor }))
      );
      for (const pClaim of payerAlloc) {
        if (pClaim.memberId === share.memberId || pClaim.owedMinor <= 0) continue;
        if (pClaim.memberId === selfMemberId) {
          map.set(share.memberId, (map.get(share.memberId) ?? 0) + pClaim.owedMinor);
        } else if (share.memberId === selfMemberId) {
          map.set(pClaim.memberId, (map.get(pClaim.memberId) ?? 0) - pClaim.owedMinor);
        }
      }
    }
  }

  return Array.from(map.entries())
    .filter(([, net]) => net !== 0)
    .map(([memberId, netMinor]) => ({ memberId, netMinor }));
}

function dedupeIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}
