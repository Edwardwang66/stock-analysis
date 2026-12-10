/** 把词典的值类型放宽成 string,用来约束翻译文件与英文词典的键完全一致。 */
export type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
