import type { Pair } from "../types";

/** What the buddy says. {n} is minutes practised today, {name} is the learner. */
export const CHEERS: Record<"milestone" | "target" | "rest" | "nudge", Pair[]> = {
  milestone: [
    ["{n} minutes today. Your future self says thanks!", "今天已经练了 {n} 分钟，未来的你会感谢现在的自己！"],
    ["{n} minutes in and still going. That is how people get fluent.", "{n} 分钟了还在坚持，流利就是这样练出来的。"],
    ["Look at that: {n} minutes of real English today!", "厉害，今天已经有 {n} 分钟真正的英语练习！"],
    ["{n} minutes done. One more small thing before you stop?", "{n} 分钟完成。再来一个小练习怎么样？"],
    ["You are on a roll, {name}. {n} minutes!", "{name}，状态正好，已经 {n} 分钟了！"],
    ["{n} minutes. Every one of them counts.", "{n} 分钟，每一分钟都算数。"],
  ],
  target: [
    ["You did it! {n} minutes, today's target is met.", "做到了！{n} 分钟，今日目标达成。"],
    ["Target met with {n} minutes. Anything from here is a bonus.", "{n} 分钟，目标完成。接下来的都是额外收获。"],
    ["That is today's target, {name}. I'm proud of you!", "今日目标完成，{name}，我为你骄傲！"],
  ],
  rest: [
    ["{n} minutes is a lot of focus. Drink some water and look out of a window.", "专注了 {n} 分钟，很不容易。喝口水，看看窗外吧。"],
    ["Your brain has worked hard for {n} minutes. Five minutes off will help it stick.", "大脑努力了 {n} 分钟，休息五分钟记得更牢。"],
  ],
  nudge: [
    ["Shall we do something small? Five minutes is enough.", "来做个小练习吧？五分钟就够。"],
    ["I warmed up my voice. Want to talk?", "我已经开好嗓子了，要聊聊吗？"],
    ["One short exercise now beats a long one never.", "现在做一个短练习，胜过一直没做的长练习。"],
    ["Pick a skill, {name}. I'll come along.", "{name}，挑一项吧，我陪你。"],
    ["A new exercise takes a minute to make. Shall I start?", "新练习一分钟就能做好，要开始吗？"],
  ],
};

export type Cheer = keyof typeof CHEERS;
const REST_EVERY = 60;

/** What is worth saying when the minutes practised today go from one number to another. */
export function cheerFor(before: number, now: number, every: number, target: number): Cheer | null {
  if (now <= before) return null;
  if (before < target && now >= target) return "target";
  if (Math.floor(now / REST_EVERY) > Math.floor(before / REST_EVERY)) return "rest";
  return Math.floor(now / every) > Math.floor(before / every) ? "milestone" : null;
}
