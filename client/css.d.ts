// For VS Code only: its TS server checks client files against the root tsconfig.json, which lacks "vite/client",
// and so flagged every *.module.css import. The build's own types come from tsconfig.client.json's "vite/client".
declare module "*.module.css" {
    const classes: {
        readonly [key: string]: string
    }
    export default classes
}

declare module "*.css" {
    const css: string
    export default css
}
