// 文字列の短い指紋（同じかどうかを見る用）
import { createHash } from 'node:crypto';

export const hash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 16);
