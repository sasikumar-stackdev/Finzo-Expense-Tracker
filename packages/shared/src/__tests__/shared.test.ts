import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCalculatorExpression } from '../utils/calculator.js';
import { formatMinorAmount, parseMajorToMinor, computeLineItemsTotalMinor, normalizeLineItems } from '../utils/currency.js';
import {
  advanceRecurringIsoDate,
  matchCategoryForText,
  parseTransactionText
} from '../utils/transaction-parser.js';
import { Category } from '../models/entities.js';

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

  it('normalizes and sums transaction line items in minor units', () => {
    const clean = normalizeLineItems([
      { id: '1', title: '  Milk ', amountMinor: 6000, quantity: 2 },
      { id: '2', title: '', amountMinor: 500 },
      { id: '3', title: 'Veggies', amountMinor: 24500 }
    ]);
    assert.equal(clean.length, 2);
    assert.equal(clean[0]!.title, 'Milk');
    assert.equal(computeLineItemsTotalMinor(clean), 30500);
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
