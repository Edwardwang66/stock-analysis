// 中文词典。每个文件都用 Shape<typeof 英文对应文件> 约束,键必须与英文完全一致。
import type { en } from "../en";
import type { Shape } from "../shape";
import common from "./common";
import home from "./home";
import desk from "./desk";
import intel from "./intel";
import symbol from "./symbol";
import tracker from "./tracker";
import screener from "./screener";
import portfolio from "./portfolio";
import alerts from "./alerts";
import sources from "./sources";
import reports from "./reports";
import help from "./help";
import widgets from "./widgets";
import analysis from "./analysis";

export const zh: Shape<typeof en> = { ...common, home, desk, intel, symbol, tracker, screener, portfolio, alerts, sources, reports, help, widgets, analysis };
