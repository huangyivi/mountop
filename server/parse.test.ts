import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCandidates, stripFence } from './parse.ts';

const good = [
  {
    name: '林夏',
    persona: '话少，先写结论',
    style: '一次只做一件事',
    background: '做过三年前端。',
    strengths: ['拆界面', '对齐交互'],
    systemPrompt: '你是林夏。',
    appearanceSeed: 1,
  },
  {
    name: '周衡',
    persona: '爱追问边界',
    style: '先列风险再动手',
    background: '带过后端小组。',
    strengths: ['接口', '排障'],
    systemPrompt: '你是周衡。',
    appearanceSeed: 2,
  },
  {
    name: '许晚',
    persona: '脾气直',
    style: '草稿很快，返工也快',
    background: '从测试转来。',
    strengths: ['用例', '回归'],
    systemPrompt: '你是许晚。',
    appearanceSeed: 3,
  },
];

test('剥掉 markdown 围栏', () => {
  assert.equal(stripFence('```json\n[1]\n```'), '[1]');
});

test('解析三名候选人', () => {
  const parsed = parseCandidates(JSON.stringify(good));
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0]?.name, '林夏');
});

test('人数不对就拒绝', () => {
  assert.throws(() => parseCandidates(JSON.stringify(good.slice(0, 2))));
});

test('候选档案读取 gender，兼容 sex 与旧协议缺省', () => {
  const batch = parseCandidates(
    JSON.stringify([{ ...good[0], gender: '非二元', sex: '男' }, { ...good[1], sex: '女' }, good[2]]),
  );
  assert.deepEqual(
    batch.map((item) => item.gender),
    ['非二元', '女', undefined],
  );
});
