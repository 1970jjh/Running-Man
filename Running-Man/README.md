<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/drive/16YRjO-EE493863kITb9o7W02UMRLIwu6

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. (AI 분석을 쓰려면) Vercel 프로젝트 환경변수에 `GEMINI_API_KEY` 를 등록하세요. 키는 서버 함수 `api/gemini.js` 에서만 사용되며 브라우저로 전달되지 않습니다. `VITE_` 로 시작하는 이름으로 키를 등록하면 브라우저에 노출되므로 사용하지 마세요. 로컬 `npm run dev` 에서는 서버 함수가 없어 샘플 분석 결과가 표시됩니다.
3. Run the app:
   `npm run dev`
