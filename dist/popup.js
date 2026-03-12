// YouTube 메모 관리 시스템

class YouTubeMemoManager {
  constructor() {
    this.currentVideoId = null;
    this.memos = {};
    this.init();
  }

  async init() {
    // DOM 요소 캐싱
    this.elements = {
      memoInput: document.getElementById('memoInput'),
      addMemoBtn: document.getElementById('addMemoBtn'),
      clearAllBtn: document.getElementById('clearAllBtn'),
      exportBtn: document.getElementById('exportBtn'),
      memosList: document.getElementById('memosList'),
      videoTitle: document.getElementById('videoTitle'),
      currentTime: document.getElementById('currentTime'),
      videoDuration: document.getElementById('videoDuration'),
    };

    // 이벤트 리스너 등록
    this.elements.addMemoBtn.addEventListener('click', () => this.addMemo());
    this.elements.clearAllBtn.addEventListener('click', () => this.clearAllMemos());
    this.elements.exportBtn.addEventListener('click', () => this.exportMemos());
    this.elements.memoInput.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key === 'Enter') {
        this.addMemo();
      }
    });

    // 초기 데이터 로드
    await this.loadCurrentVideo();
  }

  /**
   * 현재 YouTube 비디오 정보 가져오기
   */
  async loadCurrentVideo() {
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });

      // YouTube 페이지인지 확인
      if (!tab.url.includes('youtube.com')) {
        this.elements.videoTitle.textContent = '⚠️ YouTube 페이지를 열어주세요';
        this.elements.memoInput.disabled = true;
        return;
      }

      // 비디오 ID 추출
      const match = tab.url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\n?#]+)/);
      if (!match) {
        this.elements.videoTitle.textContent = '⚠️ YouTube 비디오를 선택해주세요';
        return;
      }

      this.currentVideoId = match[1];

      // 저장된 메모 로드
      await this.loadMemos();

      // 비디오 정보 가져오기 (스크립트 실행)
      chrome.tabs.executeScript(
        tab.id,
        {
          code: `
            document.title && window.postMessage({
              type: 'VIDEO_INFO',
              title: document.querySelector('h1.title yt-formatted-string')?.textContent ||
                     document.querySelector('yt-formatted-string.style-scope.yt-formatted-string')?.textContent ||
                     '제목을 로드할 수 없습니다',
              currentTime: document.querySelector('video')?.currentTime || 0,
              duration: document.querySelector('video')?.duration || 0
            }, '*');
          `,
        },
        () => {
          console.log('Script executed');
        }
      );
    } catch (error) {
      console.error('Error loading video:', error);
    }
  }

  /**
   * 저장된 메모 로드
   */
  async loadMemos() {
    const data = await chrome.storage.local.get(this.currentVideoId);
    this.memos = data[this.currentVideoId] || {};
    this.renderMemos();
  }

  /**
   * 메모 추가
   */
  async addMemo() {
    const text = this.elements.memoInput.value.trim();
    if (!text) return;

    // 현재 비디오 시간 가져오기
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });

    chrome.tabs.executeScript(tab.id, {
      code: `
        const video = document.querySelector('video');
        window.postMessage({
          type: 'GET_TIME',
          time: video ? Math.floor(video.currentTime) : 0
        }, '*');
      `,
    });

    // 메모 객체 생성
    const timestamp = new Date().toLocaleTimeString();
    const memoId = Date.now().toString();
    this.memos[memoId] = {
      id: memoId,
      text: text,
      timestamp: timestamp,
      createdAt: new Date().toISOString(),
    };

    // 저장
    await chrome.storage.local.set({
      [this.currentVideoId]: this.memos,
    });

    // UI 업데이트
    this.elements.memoInput.value = '';
    this.renderMemos();
    this.showNotification('메모가 저장되었습니다! ✅');
  }

  /**
   * 메모 삭제
   */
  async deleteMemo(memoId) {
    delete this.memos[memoId];
    await chrome.storage.local.set({
      [this.currentVideoId]: this.memos,
    });
    this.renderMemos();
    this.showNotification('메모가 삭제되었습니다');
  }

  /**
   * 모든 메모 삭제
   */
  async clearAllMemos() {
    if (confirm('정말 모든 메모를 삭제하시겠습니까?')) {
      this.memos = {};
      await chrome.storage.local.set({
        [this.currentVideoId]: this.memos,
      });
      this.renderMemos();
      this.showNotification('모든 메모가 삭제되었습니다');
    }
  }

  /**
   * 메모 목록 렌더링
   */
  renderMemos() {
    const memoIds = Object.keys(this.memos);

    if (memoIds.length === 0) {
      this.elements.memosList.innerHTML = '<p class="empty-state">저장된 메모가 없습니다</p>';
      return;
    }

    const memosHTML = memoIds
      .map(
        (id) => `
      <div class="memo-item">
        <div class="memo-content">
          <p class="memo-text">${this.escapeHtml(this.memos[id].text)}</p>
          <span class="memo-time">${this.memos[id].timestamp}</span>
        </div>
        <button class="btn-delete" onclick="manager.deleteMemo('${id}')">🗑️</button>
      </div>
    `
      )
      .join('');

    this.elements.memosList.innerHTML = memosHTML;
  }

  /**
   * 메모 내보내기 (JSON)
   */
  exportMemos() {
    if (Object.keys(this.memos).length === 0) {
      alert('내보낼 메모가 없습니다');
      return;
    }

    const exportData = {
      videoId: this.currentVideoId,
      exportedAt: new Date().toISOString(),
      memos: Object.values(this.memos),
    };

    const dataStr = JSON.stringify(exportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `youtube-memo-${this.currentVideoId}-${Date.now()}.json`;
    link.click();

    URL.revokeObjectURL(url);
    this.showNotification('메모가 내보내졌습니다 ⬇️');
  }

  /**
   * 알림 표시
   */
  showNotification(message) {
    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.textContent = message;
    document.body.appendChild(notification);

    setTimeout(() => {
      notification.remove();
    }, 2000);
  }

  /**
   * HTML 이스케이프
   */
  escapeHtml(text) {
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;',
    };
    return text.replace(/[&<>"']/g, (m) => map[m]);
  }
}

// 앱 초기화
let manager;
document.addEventListener('DOMContentLoaded', () => {
  manager = new YouTubeMemoManager();
});
