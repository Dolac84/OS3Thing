# Car Thing portrait dashboard - page test summary

- Run: 2026-12-21T08:57:46.923Z -> 2026-12-21T08:57:54.937Z (8014 ms)
- UI dir: `C:\Users\nonmi\OS3\projects\carthing-portrait\ui`
- Browser: HeadlessChrome/69.0.3497.0 (headless, 480x800, raw CDP)
- Page URL: http://127.0.0.1:64941/?api=http%3A%2F%2F127.0.0.1%3A64942&now=2026-12-20T13%3A37%3A00Z&offline=1
- Result: **0/0 passed**, 0 failed, 1 fatal error(s)

| # | Test | Result | Checks | Time |
| --- | --- | --- | --- | --- |

## Fatal errors
```
Error: waitFor timeout after 6000 ms: page app initialised (window.__dash, document complete) (last=false)
    at waitFor (file:///C:/Users/nonmi/OS3/projects/carthing-portrait/tests/run_page_tests.mjs:81:13)
    at async main (file:///C:/Users/nonmi/OS3/projects/carthing-portrait/tests/run_page_tests.mjs:4228:5)
```

## Screenshots (480x800 PNG, CDP Page.captureScreenshot)

| File | Size | Bytes | Mean luma | Max luma | Dark frac | Bright frac | Unique colours |
| --- | --- | --- | --- | --- | --- | --- | --- |

## Console / network

- Uncaught exceptions: 1
- console.error/assert calls: 0
- Page window error/unhandledrejection events: n/a
- Browser log entries: 0 (levels: {})
- HTTP(s) requests observed: 4; failed loads: 0
- Mock daemon requests: 0

## Cleanup

```json
{
  "treeKillPid": 69300,
  "profileKills": [],
  "leftoverPids": [],
  "profileRemoved": true
}
```
