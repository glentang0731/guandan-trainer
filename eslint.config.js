import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  {
    // shadcn 生成的零件把样式函数、钩子和组件放在同一个文件里导出。
    // 这些名字允许一起导出；再多导出别的仍会报错。
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': ['error', {
        allowExportNames: [
          'badgeVariants',
          'buttonGroupVariants',
          'buttonVariants',
          'navigationMenuTriggerStyle',
          'toggleVariants',
          'useFormField',
          'useSidebar',
        ],
      }],
    },
  },
])
