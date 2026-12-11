import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCalculatorExpression } from '../utils/calculator.js';
import {
  formatMinorAmount,
  parseMajorToMinor,
  computeLineItemsTotalMinor,
  normalizeLineItems,
  shouldAutoSyncLineItems
} from '../utils/currency.js';
import {
  advanceRecurringIsoDate,
  matchCategoryForText,
  parseTransactionText
} from '../utils/transaction-parser.js';
import {
  allocateByWeightsMinor,
  allocateEqualMinor,
  allocateItemizedMinor,
  computePairwiseBalancesForSelf,
  computeSimplifiedDebts
} from '../utils/split.js';
import {
  cleanMerchantName,
  extractLearnPattern,
  matchMerchantRule
} from '../utils/merchant-rules.js';
import { Category, MerchantRule, SplitExpense } from '../models/entities.js';

describe('calculator', () => {
  it('evaluates basic arithmetic with operator precedence', () => {
    assert.equal(evaluateCalculatorExpression('100+25×2'), 150);
    assert.equal(evaluateCalculatorExpression('500÷4-25'), 100);
    assert.equal(evaluateCalculatorExpression('12.50+7.50'), 20);
  });

  it('handles division by zero safely', () => {
    assert.equal(evaluateCalculatorExpression('10÷0'), null);
  });
});

describe('currency', () => {
  it('formats INR minor units with Indian numbering', () => {
    const formatted = formatMinorAmount(1250050, {
      symbol: '₹',
      position: 'prefix',
      decimalPlaces: 2,
      currencyCode: 'INR'
    });
    assert.equal(formatted, '₹12,500.50');
  });

  it('parses major string to minor integer safely', () => {
    assert.equal(parseMajorToMinor('199.95', 2), 19995);
  });

  it('normalizes and sums transaction line items in minor units including discounts', () => {
    const clean = normalizeLineItems([
      { id: '1', title: '  Milk ', amountMinor: 6000, quantity: 2 },
      { id: '2', title: '', amountMinor: 500 },
      { id: '3', title: 'Zero', amountMinor: 0 },
      { id: '4', title: 'Veggies', amountMinor: 24500 },
      { id: '5', title: 'Coupon', amountMinor: -5000 }
    ]);
    assert.equal(clean.length, 3);
    assert.equal(clean[0]!.title, 'Milk');
    assert.equal(computeLineItemsTotalMinor(clean), 25500);
    assert.equal(shouldAutoSyncLineItems(54800, []), false);
    assert.equal(shouldAutoSyncLineItems(0, []), true);
    assert.equal(shouldAutoSyncLineItems(25500, clean), true);
    assert.equal(shouldAutoSyncLineItems(30000, clean), false);
  });
});

describe('transaction parser & auto-categorizer', () => {
  it('parses UPI expense alerts and ignores OTP messages', () => {
    const parsed = parseTransactionText('Paid ₹250.50 to Swiggy via GPay from HDFC A/c XX1234');
    assert.ok(parsed);
    assert.equal(parsed.type, 'expense');
    assert.equal(parsed.amountMinor, 25050);
    assert.equal(parsed.merchant, 'Swiggy');

    const otp = parseTransactionText('Your OTP for transaction of Rs. 1500 is 482910. Do not share.');
    assert.equal(otp, null);

    const promoOnly = parseTransactionText('Special offer! Get up to ₹5000 pre-approved loan today.');
    assert.equal(promoOnly, null);

    const debitWithOfferFooter = parseTransactionText(
      'Rs.245.00 debited from HDFC A/c XX1234 to Swiggy. Offer: Get 5% cashback.'
    );
    assert.ok(debitWithOfferFooter);
    assert.equal(debitWithOfferFooter.type, 'expense');
    assert.equal(debitWithOfferFooter.amountMinor, 24500);

    const sbiNoCurrency = parseTransactionText(
      'Dear UPI user A/C X1234 debited by 250.00 on date 04Dec26 trf to SWIGGY Refno 123456'
    );
    assert.ok(sbiNoCurrency);
    assert.equal(sbiNoCurrency.type, 'expense');
    assert.equal(sbiNoCurrency.amountMinor, 25000);
    assert.equal(sbiNoCurrency.merchant, 'SWIGGY');

    const balanceOnly = parseTransactionText('Your A/c XX1234 Avl Bal is Rs.45,000.00 on 04-12-26.');
    assert.equal(balanceOnly, null);

    const cardDue = parseTransactionText('HDFC Card statement generated. Total amount due is Rs.12,450.00');
    assert.equal(cardDue, null);

    const withAvlBalFirst = parseTransactionText(
      'Avl Bal Rs 45,000.00. Debit of Rs 399.00 at Swiggy on Card XX1234.'
    );
    assert.ok(withAvlBalFirst);
    assert.equal(withAvlBalFirst.amountMinor, 39900);

    const ocrReceipt = parseTransactionText(
      '[HERO_AMOUNT] ₹91\nTransaction Successful\n791\nPaid to SWIGGY\nUPI transaction ID 433912345678',
      { allowBareReceiptAmount: true }
    );
    assert.ok(ocrReceipt);
    assert.equal(ocrReceipt.type, 'expense');
    assert.equal(ocrReceipt.amountMinor, 9100);
    assert.equal(ocrReceipt.merchant, 'SWIGGY');

    const promoChair = parseTransactionText(
      'AX-WAKFTT-P Wakefit Office Chair prices just dropped to ₹14,699! Shop now.'
    );
    assert.equal(promoChair, null);

    const creditCardExpense = parseTransactionText(
      'Alert: HDFC Credit Card XX1234 spent Rs. 1,250.00 at Amazon'
    );
    assert.ok(creditCardExpense);
    assert.equal(creditCardExpense.type, 'expense');
    assert.equal(creditCardExpense.amountMinor, 125000);

    const batteryCharged = parseTransactionText('Phone fully charged 100%');
    assert.equal(batteryCharged, null);

    const chatDummyNumber = parseTransactionText('Sent 2 photos to Rahul on 12/05');
    assert.equal(chatDummyNumber, null);

    const deliveryAlert = parseTransactionText('Order shipped! Track your package worth ₹799');
    assert.equal(deliveryAlert, null);
  });

  it('parses bank credit alerts as income', () => {
    const parsed = parseTransactionText('Your A/c XX9012 is credited with INR 1,41,066.00 from Acme Corp Salary');
    assert.ok(parsed);
    assert.equal(parsed.type, 'income');
    assert.equal(parsed.amountMinor, 14106600);
  });

  it('matches categories and advances monthly dates safely', () => {
    const cats: Category[] = [
      { id: 'c0', name: 'Car', type: 'expense', icon: 'car-outline', color: '#546e7a', sortOrder: 0, updatedAt: '', deletedAt: null },
      { id: 'c1', name: 'Food', type: 'expense', icon: 'restaurant-outline', color: '#e53935', sortOrder: 1, updatedAt: '', deletedAt: null },
      { id: 'c2', name: 'Rent', type: 'expense', icon: 'home-outline', color: '#ef6c00', sortOrder: 2, updatedAt: '', deletedAt: null }
    ];
    assert.equal(matchCategoryForText('Swiggy Card payment', 'expense', cats)?.id, 'c1');
    assert.equal(matchCategoryForText('Monthly rent bill', 'expense', cats)?.id, 'c2');

    const next = advanceRecurringIsoDate('2026-01-31T09:00:00.000Z', 'monthly');
    assert.equal(next.slice(0, 7), '2026-02');
  });
});

describe('split math & debt simplification', () => {
  it('allocates equal, weighted, and itemized shares with exact minor totals', () => {
    const eq = allocateEqualMinor(10000, ['me', 'alex', 'sam']);
    assert.deepEqual(
      eq.map((s) => s.owedMinor),
      [3334, 3333, 3333]
    );

    const wt = allocateByWeightsMinor(10000, [
      { memberId: 'me', weight: 2 },
      { memberId: 'alex', weight: 1 }
    ]);
    assert.equal(wt[0]!.owedMinor + wt[1]!.owedMinor, 10000);
    assert.equal(wt[0]!.owedMinor, 6667);

    // Pizza 600 shared by alex+sam, Drinks 300 by me+alex, Tax/fee 90 distributed pro-rata
    const itemShares = allocateItemizedMinor(
      99000,
      [
        { itemId: 'i1', title: 'Pizza', amountMinor: 60000, sharedByMemberIds: ['alex', 'sam'] },
        { itemId: 'i2', title: 'Drinks', amountMinor: 30000, sharedByMemberIds: ['me', 'alex'] }
      ],
      ['me', 'alex', 'sam']
    );
    const totalAllocated = itemShares.reduce((s, x) => s + x.owedMinor, 0);
    assert.equal(totalAllocated, 99000);
    const meShare = itemShares.find((x) => x.memberId === 'me')?.owedMinor;
    const alexShare = itemShares.find((x) => x.memberId === 'alex')?.owedMinor;
    const samShare = itemShares.find((x) => x.memberId === 'sam')?.owedMinor;
    assert.equal(meShare, 16500);
    assert.equal(alexShare, 49500);
    assert.equal(samShare, 33000);
  });

  it('computes pairwise balances and simplifies multi-member debts', () => {
    const expenses: SplitExpense[] = [
      {
        id: 'e1',
        groupId: 'g1',
        title: 'Hotel',
        totalMinor: 30000,
        splitMode: 'equal',
        payers: [{ memberId: 'me', paidMinor: 30000 }],
        shares: allocateEqualMinor(30000, ['me', 'alex', 'sam']),
        occurredAt: '2026-12-10T10:00:00.000Z',
        note: '',
        updatedAt: '2026-12-10T10:00:00.000Z',
        deletedAt: null
      },
      {
        id: 'e2',
        groupId: 'g1',
        title: 'Cab',
        totalMinor: 15000,
        splitMode: 'equal',
        payers: [{ memberId: 'alex', paidMinor: 15000 }],
        shares: allocateEqualMinor(15000, ['me', 'alex', 'sam']),
        occurredAt: '2026-12-10T12:00:00.000Z',
        note: '',
        updatedAt: '2026-12-10T12:00:00.000Z',
        deletedAt: null
      }
    ];

    // Total 450 across 3 = 150 each. Me paid 300 (+150), Alex paid 150 (0), Sam paid 0 (-150).
    const simplified = computeSimplifiedDebts(expenses);
    assert.equal(simplified.length, 1);
    assert.deepEqual(simplified[0], { fromMemberId: 'sam', toMemberId: 'me', amountMinor: 15000 });

    const pairwise = computePairwiseBalancesForSelf(expenses, 'me');
    const alexNet = pairwise.find((p) => p.memberId === 'alex')?.netMinor ?? 0;
    const samNet = pairwise.find((p) => p.memberId === 'sam')?.netMinor ?? 0;
    assert.equal(alexNet, 5000);
    assert.equal(samNet, 10000);
  });
});

describe('merchant clean name formatter & rule matching', () => {
  it('cleans messy UPI and bank statement strings into readable merchant names', () => {
    assert.equal(cleanMerchantName('UPI/43412/PAYTMQR28X/RAJU TEA'), 'Raju Tea');
    assert.equal(cleanMerchantName('UPI/DR/434512908/ZOMATO MEDIA PVT/HDFC/paytmqr'), 'Zomato');
    assert.equal(cleanMerchantName('AVENUE SUPERMARTS LTD MUMBAI'), 'DMart');
    assert.equal(cleanMerchantName('raju.tea@okaxis'), 'Raju Tea');
    assert.equal(cleanMerchantName('UBER INDIA PVT LTD (Auto-captured)'), 'Uber');
  });

  it('extracts durable learning patterns and matches most specific active rule', () => {
    assert.equal(extractLearnPattern('UPI/43412/PAYTMQR28X/RAJU TEA'), 'raju tea');
    const hdfcSms = [
      'Sent Rs.25.00',
      'From HDFC Bank A/C *6026',
      'To FATTOUSH RESTAURANT AND G',
      'On 11/12/26',
      'Ref 981900089904',
      'Not You?',
      'Call 18002586161/SMS BLOCK UPI to 7308080808'
    ].join('\n');
    const parsedHdfc = parseTransactionText(hdfcSms);
    assert.equal(parsedHdfc?.merchant, 'FATTOUSH RESTAURANT AND G');
    assert.equal(cleanMerchantName(parsedHdfc!.merchant), 'Fattoush Restaurant And G');
    assert.equal(extractLearnPattern(hdfcSms), 'fattoush restaurant and g');
    const rules: MerchantRule[] = [
      {
        id: 'r1',
        matchPattern: 'raju',
        cleanName: 'Raju General',
        categoryId: 'cat-other',
        accountId: null,
        hitCount: 1,
        isActive: true,
        updatedAt: '2026-12-10T00:00:00Z',
        deletedAt: null
      },
      {
        id: 'r2',
        matchPattern: 'raju tea',
        cleanName: 'Raju Chai',
        categoryId: 'cat-food',
        accountId: 'acc-hdfc',
        hitCount: 2,
        isActive: true,
        updatedAt: '2026-12-10T00:00:00Z',
        deletedAt: null
      }
    ];

    const matched = matchMerchantRule('UPI/43412/PAYTMQR28X/RAJU TEA', rules);
    assert.equal(matched?.id, 'r2');
    assert.equal(matched?.cleanName, 'Raju Chai');
  });
});
