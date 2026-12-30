const ownerLines = [
  '高峰，聊聊需求？',
  '先定验收标准，后面就少爬两座山。',
  '白板还有空位，想画点什么？',
  '您说目标，我来安排分工。',
];

const staffLines = [
  '老板好，来杯咖啡？',
  '我在想，勇攀高峰算不算团建？',
  '今天窗外的山特别清楚。',
  '需求给负责人就好，我听安排。',
];

const puaLines = [
  '这个结果，和高峰的标准还差一截。',
  '别人这个点已经交了。你再看看。',
  '不是不能做，是你还没把它做完。',
  '勇攀高峰，不是在工位上等。',
  '我要的是能上线的东西，不是进度解释。',
  '今天这版，我没法拿去见人。',
];

export function talkLine(kind: 'owner' | 'staff' | 'pua', seed: number): string {
  const pool = kind === 'owner' ? ownerLines : kind === 'pua' ? puaLines : staffLines;
  return pool[Math.abs(seed) % pool.length]!;
}
