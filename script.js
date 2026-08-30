/* =========================================================
   설정값
   ========================================================= */

// [필수] Google Apps Script 웹앱 배포 URL을 아래에 입력하세요.
// Apps Script(스프레드시트에 연결) > 배포 > 웹 앱으로 배포 후 발급되는 URL을 붙여넣으면 됩니다.
// 비워두면 시트 저장 없이 콘솔 로그만 남기고 정상 진행됩니다(테스트 가능).
const GAS_WEB_APP_URL = ""; // 예: "https://script.google.com/macros/s/AKfycb.../exec"

// Anthropic API 모델명 — 배포 시점의 최신 모델명을 docs.claude.com에서 확인 후 필요하면 교체하세요.
const AI_MODEL = "claude-sonnet-5";

/* =========================================================
   상태
   ========================================================= */

const state = {
  petName: "",
  petType: "",
  petBreed: "",
  petAge: "",
  petWeight: "",
  visitReasons: [],
  currentProduct: "",
  petNotes: "",
  trustScore: "",
  apiKey: "",
  aiRecommendedType: "",
  aiReasonText: "",
  isDemoMode: false,
  reactionScore: null,
  applicantName: "",
  applicantContact: ""
};

/* =========================================================
   화면 전환
   ========================================================= */

function showScreen(id) {
  document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
  document.getElementById(id).classList.add("active");
  window.scrollTo({ top: 0, behavior: "instant" });
}

document.getElementById("btn-start").addEventListener("click", () => {
  showScreen("screen-profile");
});

/* =========================================================
   화면 2: 프로필 입력 → 검증 → AI 호출
   ========================================================= */

document.getElementById("form-profile").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("profile-error");
  errorBox.hidden = true;

  const petName = document.getElementById("pet-name").value.trim();
  const petType = document.getElementById("pet-type").value;
  const petAge = document.getElementById("pet-age").value;
  const trustScore = document.getElementById("trust-score").value;
  const apiKey = document.getElementById("api-key").value.trim();
  const visitReasons = Array.from(
    document.querySelectorAll('input[name="visit-reason"]:checked')
  ).map((el) => el.value);

  if (!petName || !petType || petAge === "" || visitReasons.length === 0 || !trustScore) {
    errorBox.textContent = "필수 항목(*)을 모두 입력해주세요.";
    errorBox.hidden = false;
    return;
  }

  state.petName = petName;
  state.petType = petType;
  state.petBreed = document.getElementById("pet-breed").value.trim();
  state.petAge = petAge;
  state.petWeight = document.getElementById("pet-weight").value;
  state.visitReasons = visitReasons;
  state.currentProduct = document.getElementById("current-product").value.trim();
  state.petNotes = document.getElementById("pet-notes").value.trim();
  state.trustScore = trustScore;
  state.apiKey = apiKey;

  showScreen("screen-report");
  document.getElementById("report-loading").hidden = false;
  document.getElementById("report-result").hidden = true;
  document.getElementById("report-error").hidden = true;
  document.getElementById("loading-text").textContent = `${petName}의 정보를 분석하고 있어요...`;

  const isDemoMode = !apiKey;
  state.isDemoMode = isDemoMode;
  document.getElementById("demo-badge").hidden = !isDemoMode;

  try {
    const result = isDemoMode
      ? await getMockRecommendation(state)
      : await getAIRecommendation(state);
    state.aiRecommendedType = result.recommendedType;
    state.aiReasonText = result.reason;

    document.getElementById("report-text").textContent = `${petName}는 ${result.reason}`;
    document.getElementById("report-loading").hidden = true;
    document.getElementById("report-result").hidden = false;
  } catch (err) {
    console.error(err);
    document.getElementById("report-loading").hidden = true;
    const errBox = document.getElementById("report-error");
    errBox.textContent = "추천 생성 중 문제가 발생했습니다. API 키를 확인하거나 잠시 후 다시 시도해주세요. (" + err.message + ")";
    errBox.hidden = false;
  }
});

/* =========================================================
   AI 기능: 반려동물 정보 → 배합 유형 분류 + 이유 요약
   AI 입력: 종류, 견종/묘종, 연령, 체중, 병원방문사유, 현재제품, 특이사항
   AI 처리: 사전 확정 규칙표 기반 분류 + 자연어 요약 (배합을 새로 판정하지 않음)
   AI 출력: { recommendedType, reason } JSON
   ========================================================= */

async function getAIRecommendation(data) {
  const systemPrompt = `당신은 반려동물 영양 정보를 정리해주는 도우미입니다.
아래 규칙표를 참고하여, 입력된 반려동물 정보에 해당하는 배합 유형을 분류하고
왜 이 유형이 참고할 만한지 1~2문장으로 자연스럽게 요약하세요.

[규칙표]
- 병원방문사유에 "피부"가 포함되고 "소화기"는 없으면 -> recommendedType: "피부.피모 케어형"
- 병원방문사유에 "소화기"가 포함되고 "피부"는 없으면 -> recommendedType: "프로바이오틱스 강화형"
- "피부"와 "소화기"가 모두 포함되면 -> recommendedType: "복합 케어형"
- "해당없음"만 있거나 정보가 불충분하면 -> recommendedType: "추가 확인 필요", reason에는 배합을 단정하지 말고 수의사 상담을 권하는 안내만 작성

[반드시 지킬 것]
- 질병을 진단하거나 "치료된다/낫는다"고 단정하지 마세요.
- 특정 성분의 안전성이나 효능을 보장하는 표현을 쓰지 마세요.
- 모든 문장은 "영양 설계 참고용 안내"라는 범위를 벗어나지 않게 작성하세요.
- 반드시 아래 JSON 형식으로만 응답하고, 다른 텍스트는 포함하지 마세요.

출력 형식: {"recommendedType": "...", "reason": "..."}`;

  const userMessage = `
반려동물 이름: ${data.petName}
종류: ${data.petType}
견종/묘종: ${data.petBreed || "미기재"}
나이: ${data.petAge}세
체중: ${data.petWeight || "미기재"}kg
최근 1년 병원방문 사유: ${data.visitReasons.join(", ")}
현재 급여 중인 제품: ${data.currentProduct || "없음"}
특이사항: ${data.petNotes || "없음"}
`;

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": data.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify({
      model: AI_MODEL,
      max_tokens: 300,
      system: systemPrompt,
      messages: [{ role: "user", content: userMessage }]
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API 오류(${response.status}): ${errText.slice(0, 120)}`);
  }

  const json = await response.json();
  const textBlock = json.content.find((b) => b.type === "text");
  if (!textBlock) throw new Error("AI 응답에서 텍스트를 찾을 수 없습니다.");

  let parsed;
  try {
    const cleaned = textBlock.text.trim().replace(/^```json/, "").replace(/```$/, "").trim();
    parsed = JSON.parse(cleaned);
  } catch (e) {
    throw new Error("AI 응답을 해석할 수 없습니다.");
  }

  if (!parsed.recommendedType || !parsed.reason) {
    throw new Error("AI 응답 형식이 올바르지 않습니다.");
  }
  return parsed;
}

/* =========================================================
   데모 모드: API 키가 없을 때, 실제 AI 호출 없이
   AI 시스템 프롬프트와 동일한 규칙표를 로컬에서 계산해 보여줌.
   화면 흐름·UI 검증용이며, 실제 AI 응답이 아님을 배지로 항상 표시함.
   ========================================================= */

async function getMockRecommendation(data) {
  await new Promise((resolve) => setTimeout(resolve, 700)); // 로딩 체감을 위한 지연

  const hasSkin = data.visitReasons.includes("피부");
  const hasDigestive = data.visitReasons.includes("소화기");

  if (hasSkin && hasDigestive) {
    return {
      recommendedType: "복합 케어형",
      reason: "피부와 소화기 문제가 함께 있어, 지방산과 유산균이 모두 강화된 배합을 참고해보시길 권해드립니다."
    };
  }
  if (hasSkin) {
    return {
      recommendedType: "피부·피모 케어형",
      reason: "피부 문제가 있어, 지방산 함량을 조정한 케어형 배합을 참고해보시길 권해드립니다."
    };
  }
  if (hasDigestive) {
    return {
      recommendedType: "프로바이오틱스 강화형",
      reason: "소화기 문제가 있어, 유산균이 강화된 배합을 참고해보시길 권해드립니다."
    };
  }
  return {
    recommendedType: "추가 확인 필요",
    reason: "현재 입력된 정보만으로는 특정 배합을 권해드리기 어려워요. 수의사와 상담 후 배합을 결정하시길 권장드립니다."
  };
}

/* =========================================================
   화면 3: 즉시 반응(5점) + 다음 화면 이동
   ========================================================= */

document.getElementById("reaction-scale").addEventListener("click", (e) => {
  const btn = e.target.closest(".reaction-btn");
  if (!btn) return;
  document.querySelectorAll(".reaction-btn").forEach((b) => b.classList.remove("selected"));
  btn.classList.add("selected");
  state.reactionScore = Number(btn.dataset.score);
});

document.getElementById("btn-to-sample").addEventListener("click", () => {
  const today = new Date();
  document.getElementById("cert-date").textContent = today.toISOString().slice(0, 10);
  showScreen("screen-sample");
});

/* =========================================================
   화면 4: 원료이력 확인 + 샘플 신청 (동의 필수)
   ========================================================= */

document.getElementById("form-sample").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("sample-error");
  errorBox.hidden = true;

  const name = document.getElementById("applicant-name").value.trim();
  const contact = document.getElementById("applicant-contact").value.trim();
  const consent = document.getElementById("consent-check").checked;

  if (!name || !contact) {
    errorBox.textContent = "이름과 연락처를 입력해주세요.";
    errorBox.hidden = false;
    return;
  }
  if (!consent) {
    errorBox.textContent = "개인정보 수집.이용에 동의해주셔야 샘플 신청이 가능합니다.";
    errorBox.hidden = false;
    return;
  }

  state.applicantName = name;
  state.applicantContact = contact;

  const submitBtn = e.target.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = "처리 중...";

  await logToGoogleSheets(state);

  submitBtn.disabled = false;
  submitBtn.textContent = "샘플 신청하기";
  showScreen("screen-done");
});

/* =========================================================
   Google Sheets 저장 연동 (선택)
   PRD 7단계에서 [필요]로 판단된 핵심 컬럼을 한 번에 기록합니다.
   GAS_WEB_APP_URL이 비어있으면 콘솔에만 기록하고 넘어갑니다.
   ========================================================= */

async function logToGoogleSheets(data) {
  const payload = {
    timestamp: new Date().toISOString(),
    visitReasons: data.visitReasons.join(","),
    trustScore: data.trustScore,
    aiRecommendedType: data.aiRecommendedType,
    isDemoMode: data.isDemoMode ? "Y" : "N",
    reactionScore: data.reactionScore ?? "",
    sampleRequested: "Y",
    contact: data.applicantContact
  };

  if (!GAS_WEB_APP_URL) {
    console.log("[Sheets 저장 생략 - GAS_WEB_APP_URL 미설정]", payload);
    return;
  }

  try {
    await fetch(GAS_WEB_APP_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    console.error("Sheets 저장 실패:", err);
  }
}

/*
참고용 Apps Script(doPost) 예시 - 스프레드시트 컨테이너 스크립트에 아래 코드를 넣고
"배포 > 웹 앱"으로 배포한 뒤 발급되는 URL을 위 GAS_WEB_APP_URL에 입력하세요.

function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var d = JSON.parse(e.postData.contents);
  sheet.appendRow([
    d.timestamp, d.visitReasons, d.trustScore,
    d.aiRecommendedType, d.reactionScore, d.sampleRequested, d.contact
  ]);
  return ContentService.createTextOutput("ok");
}
*/
