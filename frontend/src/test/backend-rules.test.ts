import { expect, it } from "vitest";
// @ts-expect-error the backend is plain JavaScript with no types
import * as backend from "../../../backend/src/rules.js";
import { NENO_TO_USDT } from "@/game/exchange";
import { AD_MULTIPLIER, fightRewardMilli } from "@/game/fight-reward";
import { MINE_STEP_MILLI } from "@/game/neno-balance";
import { BOOST_PLAN, MINING_PLANS, POPS_PER_TOKEN } from "@/game/plans";
import { CHANNEL_REWARD_COINS, REFERRAL_BALANCE_GOAL, REFERRAL_MILESTONES, TASK_CHATS } from "@/game/task-rules";

it("the backend charges and pays exactly what the app shows", () => {
  expect(backend.MINING_PLANS).toEqual(MINING_PLANS);
  expect(backend.BOOST_PLAN).toEqual(BOOST_PLAN);
  expect(backend.POPS_PER_TOKEN).toBe(POPS_PER_TOKEN);
  expect(backend.MINE_STEP_MILLI).toBe(MINE_STEP_MILLI);
  expect(backend.FIGHT_REWARD_MILLI).toBe(fightRewardMilli(false));
  expect(backend.AD_MULTIPLIER).toBe(AD_MULTIPLIER);
  expect(backend.USDT_MICRO_PER_NENO_MILLI).toBe(NENO_TO_USDT * 1000);
  expect(backend.START_COINS).toBe(0);
  expect(backend.CHANNEL_REWARD_COINS).toBe(CHANNEL_REWARD_COINS);
  expect(backend.TASK_CHATS).toEqual(TASK_CHATS);
  expect(backend.REFERRAL_BALANCE_GOAL_MILLI).toBe(REFERRAL_BALANCE_GOAL * 1000);
  expect(backend.REFERRAL_MILESTONES).toEqual(REFERRAL_MILESTONES);
});
