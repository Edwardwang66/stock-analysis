// 英文词典(键的来源)。common 的各组直接放在顶层(nav.*、terms.*),其余按命名空间。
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

export const en = { ...common, home, desk, intel, symbol, tracker, screener, portfolio, alerts, sources, reports, help, widgets, analysis };
