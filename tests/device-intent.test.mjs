// device-intent.js — 폰·PC 연동 자체를 다루는 말(2026-12-06)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { parse } = require('../device-intent.js');
const k = (t) => (parse(t) || {}).kind || null;
test('폰 카메라 사진 요청', () => { for (const t of ['폰으로 사진 찍어서 보내 줘', '폰 카메라로 이 영수증 찍어 줘', '핸드폰으로 촬영해 줘', '스마트폰으로 서류 찍어 주세요']) assert.equal(k(t), 'photo', t); });
test('폰 연동 켜기·끄기', () => { assert.equal(k('폰 연동 꺼 줘'), 'link-off'); assert.equal(k('폰 연동 켜 줘'), 'link-on'); assert.equal(k('폰 연동 해제해 줘'), 'link-off'); });
test('상태 확인은 질문 모양도 받는다', () => { for (const t of ['폰 연동 상태 알려 줘', '폰 연동 켜져 있어?', '지금 폰 연결돼 있어?']) assert.equal(k(t), 'status', t); });
test('질문·방법·부정·취소·과거형·딴 말은 잡지 않는다(AC 가 답)', () => { for (const t of ['폰으로 사진 찍는 방법 알려 줘', '폰 연동 끄지 마', '폰 연동 어떻게 켜?', '폰으로 찍은 사진 보여 줘', '사진 올릴게', '폰 연동 켜 줘 말고 꺼 줘', '폰 가격이 얼마야', '폰으로 사진 찍지 마', '', null]) assert.equal(k(t), null, String(t)); });
