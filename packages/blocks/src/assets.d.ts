// A file Vite serves as it is and imports as its address.
declare module "*?url" {
  const url: string;
  export default url;
}
