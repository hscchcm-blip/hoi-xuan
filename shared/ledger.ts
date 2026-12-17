import type { BankInfo, Player, SettlementTransfer } from './types.js';

export interface BankOption {
  code: string;
  shortName: string;
  fullName: string;
}

export const VIET_BANKS: BankOption[] = [
  { code: 'VCB', shortName: 'Vietcombank', fullName: 'Ngân hàng Ngoại thương Việt Nam' },
  { code: 'TCB', shortName: 'Techcombank', fullName: 'Ngân hàng Kỹ thương Việt Nam' },
  { code: 'MB', shortName: 'MB Bank', fullName: 'Ngân hàng Quân đội' },
  { code: 'BIDV', shortName: 'BIDV', fullName: 'Ngân hàng Đầu tư và Phát triển' },
  { code: 'ICB', shortName: 'VietinBank', fullName: 'Ngân hàng Công thương Việt Nam' },
  { code: 'ACB', shortName: 'ACB', fullName: 'Ngân hàng Á Châu' },
  { code: 'VPB', shortName: 'VPBank', fullName: 'Ngân hàng Việt Nam Thịnh Vượng' },
  { code: 'TPB', shortName: 'TPBank', fullName: 'Ngân hàng Tiên Phong' },
  { code: 'STB', shortName: 'Sacombank', fullName: 'Ngân hàng Sài Gòn Thương Tín' },
  { code: 'VBA', shortName: 'Agribank', fullName: 'Ngân hàng Nông nghiệp & PTNT' },
  { code: 'VIB', shortName: 'VIB', fullName: 'Ngân hàng Quốc tế' },
  { code: 'SHB', shortName: 'SHB', fullName: 'Ngân hàng Sài Gòn - Hà Nội' },
  { code: 'HDB', shortName: 'HDBank', fullName: 'Ngân hàng Phát triển TP.HCM' },
  { code: 'OCB', shortName: 'OCB', fullName: 'Ngân hàng Phương Đông' },
  { code: 'MSB', shortName: 'MSB', fullName: 'Ngân hàng Hàng Hải' },
  { code: 'CAKE', shortName: 'CAKE by VPBank', fullName: 'Ngân hàng số CAKE' },
  { code: 'TIMO', shortName: 'Timo', fullName: 'Ngân hàng số Timo' },
];

export const POINT_RATE_PRESETS = [
  { value: 1000, label: '1k / điểm' },
  { value: 2000, label: '2k / điểm' },
  { value: 5000, label: '5k / điểm' },
  { value: 10000, label: '10k / điểm' },
  { value: 20000, label: '20k / điểm' },
  { value: 50000, label: '50k / điểm' },
];

/**
 * Min-Cash-Flow greedy debt simplification.
 * Guarantees exact settlement with minimal number of bank transfers (<= N - 1).
 */
export function calculateSettlements(
  players: Player[],
  pointValueVnd: number
): SettlementTransfer[] {
  const debtors = players
    .filter((p) => p.balance < 0)
    .map((p) => ({ player: p, remaining: -p.balance }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = players
    .filter((p) => p.balance > 0)
    .map((p) => ({ player: p, remaining: p.balance }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: SettlementTransfer[] = [];

  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settledPoints = Math.min(debtor.remaining, creditor.remaining);

    if (settledPoints > 0) {
      transfers.push({
        fromId: debtor.player.id,
        fromName: debtor.player.name,
        toId: creditor.player.id,
        toName: creditor.player.name,
        points: settledPoints,
        vnd: settledPoints * pointValueVnd,
        toBankInfo: creditor.player.bankInfo,
      });
    }

    debtor.remaining -= settledPoints;
    creditor.remaining -= settledPoints;

    if (debtor.remaining === 0) i++;
    if (creditor.remaining === 0) j++;
  }

  return transfers;
}

export function formatVnd(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amount));
  return `${sign}${abs.toLocaleString('vi-VN')}đ`;
}

export function formatVndCompact(amount: number): string {
  const sign = amount > 0 ? '+' : amount < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amount));
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}${Number.isInteger(m) ? m : m.toFixed(1)}tr`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${sign}${abs}đ`;
}

export function formatPoints(points: number): string {
  if (points > 0) return `+${points.toLocaleString('vi-VN')}`;
  return points.toLocaleString('vi-VN');
}

export function buildVietQrUrl(
  bankInfo: BankInfo,
  amountVnd: number,
  addInfo: string
): string {
  const cleanAcct = bankInfo.accountNumber.replace(/\s+/g, '');
  const params = new URLSearchParams({
    amount: String(Math.max(0, Math.round(amountVnd))),
    addInfo: addInfo.slice(0, 50),
    accountName: bankInfo.accountName || '',
  });
  return `https://img.vietqr.io/image/${encodeURIComponent(bankInfo.bankCode)}-${encodeURIComponent(cleanAcct)}-compact2.png?${params.toString()}`;
}

export function buildSettlementSummaryText(
  roomCode: string,
  players: Player[],
  settlements: SettlementTransfer[],
  pointValueVnd: number
): string {
  const lines: string[] = [
    `HỘI XUÂN — CHỐT SỔ PHÒNG ${roomCode}`,
    `Quy đổi: 1 điểm = ${formatVnd(pointValueVnd)}`,
    '',
    'BẢNG ĐIỂM:',
    ...[...players]
      .sort((a, b) => b.balance - a.balance)
      .map(
        (p, idx) =>
          `${idx + 1}. ${p.name}: ${formatPoints(p.balance)} điểm (${p.balance >= 0 ? '+' : ''}${formatVnd(p.balance * pointValueVnd)})`
      ),
  ];

  if (settlements.length > 0) {
    lines.push('', 'CHUYỂN KHOẢN GỌN NHẤT:');
    for (const t of settlements) {
      const bankNote = t.toBankInfo?.accountNumber
        ? ` [${t.toBankInfo.bankCode} ${t.toBankInfo.accountNumber}]`
        : '';
      lines.push(
        `• ${t.fromName} → ${t.toName}: ${formatVnd(t.vnd)} (${t.points} điểm)${bankNote}`
      );
    }
  } else {
    lines.push('', 'Cả nhà huề vốn — không ai nợ ai!');
  }

  return lines.join('\n');
}
