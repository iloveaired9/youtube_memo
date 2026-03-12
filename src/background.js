/**
 * YouTube 메모 확장 프로그램 - Background Service Worker
 * YouTube 페이지에서 메모 데이터를 주고받는 역할
 */

// 확장 프로그램 설치/업데이트 이벤트
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('YouTube 시청 메모 확장이 설치되었습니다!');
  }
  
  // 아이콘 클릭 시 사이드 패널이 열리도록 설정
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error(error));
});


// 탭 업데이트 이벤트 리스너
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url?.includes('youtube.com')) {
    console.log('YouTube 페이지 감지:', tab.url);
  }
});

// 메시지 리스너
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('메시지 수신:', request);

  switch (request.type) {
    case 'GET_MEMOS':
      // 저장된 메모 반환
      chrome.storage.local.get(request.videoId, (result) => {
        sendResponse(result[request.videoId] || {});
      });
      return true; // 비동기 응답 예정

    case 'SAVE_MEMO':
      // 메모 저장
      chrome.storage.local.set({
        [request.videoId]: request.memos,
      });
      sendResponse({ success: true });
      break;

    case 'DELETE_MEMO':
      // 메모 삭제
      chrome.storage.local.get(request.videoId, (result) => {
        const memos = result[request.videoId] || {};
        delete memos[request.memoId];
        chrome.storage.local.set({
          [request.videoId]: memos,
        });
        sendResponse({ success: true });
      });
      return true;

    default:
      sendResponse({ error: 'Unknown request type' });
  }
});

// 스토리지 변경 모니터링
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local') {
    console.log('스토리지 변경 감지:', changes);
  }
});
