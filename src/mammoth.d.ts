/** mammoth 1.x 不带类型声明，这里只声明 M1 用到的那一个方法。 */
declare module "mammoth/mammoth.browser" {
  interface Mammoth {
    extractRawText(input: {
      arrayBuffer: ArrayBuffer;
    }): Promise<{ value: string; messages: unknown[] }>;
  }
  const mammoth: Mammoth;
  export default mammoth;
}
