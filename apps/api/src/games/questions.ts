export type Question = {
  text: string;
  options: [string, string, string, string];
};

/** Neutral ice-breakers; scoring is "match the majority", not a fixed answer key. */
export const QUESTIONS: Question[] = [
  {
    text: '部门群里最常见的回复是？',
    options: ['收到', '好的', '哈哈哈', '表情包'],
  },
  {
    text: '开会前五分钟，大家通常在做什么？',
    options: ['改 PPT', '找笔', '聊天', '点外卖'],
  },
  {
    text: '活动结束后最想去的地方是？',
    options: ['食堂', '宿舍', '便利店', '奶茶店'],
  },
  {
    text: '准备物料时最容易漏掉的是？',
    options: ['胶带', '剪刀', '插线板', '打印纸'],
  },
  {
    text: '最常被临时调整的是？',
    options: ['时间', '地点', '人员', '流程'],
  },
  {
    text: '团学工作里最治愈的瞬间是？',
    options: ['活动顺利结束', '被夸了', '一起吃饭', '收工回宿舍'],
  },
  {
    text: '如果只能带一样东西去现场？',
    options: ['充电宝', '水', '雨伞', '零食'],
  },
  {
    text: '群里发通知后，最先回应的是？',
    options: ['主负', '相负', '值班同学', '所有人同时'],
  },
  {
    text: '最容易被大家忽略的准备工作是？',
    options: ['签到表', '摄影', '设备测试', '场地申请'],
  },
  {
    text: '活动复盘时，大家最常说的一句话是？',
    options: ['下次早点准备', '这次挺好的', '辛苦大家', '还可以更好'],
  },
];
