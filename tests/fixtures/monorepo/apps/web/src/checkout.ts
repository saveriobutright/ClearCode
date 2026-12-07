import { calculate } from '@sample/core';
import { adjust } from '@local/adjust';
export function checkout() {
  notify();
  return adjust(calculate(4));
}
export function payment(card: boolean) {
  return import(card ? './card' : './cash');
}
