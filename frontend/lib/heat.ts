/** 热力图瓦片里涨跌色占多少(%):最弱 15,最强 55。再深,深色主题的正文字对比度就不到 4.5:1。 */
export const heatShare = (strength: number): number => Math.round(15 + 40 * Math.min(1, Math.abs(strength)));
