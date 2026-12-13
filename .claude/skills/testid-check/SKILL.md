---
name: testid-check
description: 공고 2.6절 채점용 표지(data-testid)가 화면마다 빠짐없이, 철자대로, 올바른 위치에 있는지 점검한다. 화면을 만들거나 고친 뒤, 배포 전에 쓴다.
---

# 채점용 표지 점검

1. 공고 2.6절 표지 목록(아래)과 코드의 `data-testid` 값을 비교한다.
   - `grep -rhoE 'data-testid="[^"]+"|data-testid=\{[^}]+\}' app components`
   - 목록에 없는 이름은 오타 의심으로 보고한다.
2. 위치 규칙을 확인한다.
   - `contest-link`는 첫 화면 목록, `answer-choice`는 그 문항의 `attempt-question` 안
   - `question-approve`는 초안 카드마다 1개, 승인한 문항에는 없음, 본문은 같은 카드에 글자로
   - `start-attempt`는 새 응시에만(이어 풀기 단추에는 붙이지 않음)
   - `my-choice`, `correct-choice`는 `my-answer-row` 안, `rank`/`name`/`score`/`elapsed`는 `leaderboard-row` 안
   - `rank`, `score`, `elapsed`에는 숫자만
   - `result`는 화면마다 1개, 「제출」「지각」「막힘」「실패」로 시작
   - `build-sha`, `submitter`는 로그인하지 않은 첫 화면에도
3. 앱이 떠 있으면 브라우저(Playwright MCP)로 화면마다 공고 2.6.11항 점검 코드를 실행해 결과를 그대로 붙인다.

표지 목록: login-email, login-password, login-submit, login-github, logout, contest-title, contest-starts, contest-ends, contest-save, contest-new, question-body, question-choice-1~4, question-correct, question-save, source-text, source-save, ai-draft, question-criterion, question-evidence, question-evidence-source, question-approve, contest-link, start-attempt, attempt-question, answer-choice, leave-count, submit-answers, result, my-answers, my-score, my-answer-row, my-choice, correct-choice, my-answers-link, leaderboard-row, rank, name, score, elapsed, leaderboard-link, build-sha, submitter

보고할 때는 실행한 명령과 출력 원문을 붙인다.
