---
bump: patch
desktop: changed
browser: changed
phone: changed
website: unchanged
docs: changed
macos: changed
ios: limited: the standalone iPhone reader does not run the desktop server
android: limited: the standalone Android reader does not run the desktop server
---

## Technical

- Update FastAPI to 0.168.1 in the shared server and refresh the runtime license inventory from #212.
- Update typescript-eslint to 8.76.0 and the React type definitions to 19.3.4 from #211.
- Check the export API and startup cleanup at an actual sentence save while the export is running.
