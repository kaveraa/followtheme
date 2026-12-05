import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { core: 'src/core.ts', react: 'src/react.tsx', vue: 'src/vue.ts' },
  dts: true,
});
