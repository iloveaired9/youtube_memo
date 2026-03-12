// YouTube 메모 관리 시스템 - Side Panel Version

class YouTubeMemoManager {
  constructor() {
    this.currentVideoId = null;
    this.memos = {};
    this.init();
  }

  async init() {
    // 데이터 상태
    this.folders = [];
    this.videoLibrary = {};
    this.currentFolderId = ''; // 현재 비디오의 폴더
    this.selectedFilterId = 'all'; // 라이브러리 필터
    this.currentView = 'current';
    this.viewMode = 'grid'; // 'grid' or 'list'



    // DOM 요소 캐싱
    this.elements = {
      // 탭 및 뷰
      tabCurrent: document.getElementById('tabCurrent'),
      tabLibrary: document.getElementById('tabLibrary'),
      currentVideoView: document.getElementById('currentVideoView'),
      libraryView: document.getElementById('libraryView'),
      
      // 라이브러리 상단
      viewGridBtn: document.getElementById('viewGridBtn'),
      viewListBtn: document.getElementById('viewListBtn'),
      refreshLibraryBtn: document.getElementById('refreshLibraryBtn'),
      
      // 현재 영상 요소
      memoInput: document.getElementById('memoInput'),
      addMemoBtn: document.getElementById('addMemoBtn'),
      clearAllBtn: document.getElementById('clearAllBtn'),
      exportBtn: document.getElementById('exportBtn'),
      memosList: document.getElementById('memosList'),
      videoTitle: document.getElementById('videoTitle'),
      currentTime: document.getElementById('currentTime'),
      videoDuration: document.getElementById('videoDuration'),
      folderSelect: document.getElementById('folderSelect'),
      newFolderBtn: document.getElementById('newFolderBtn'),
      updateVideoBtn: document.getElementById('updateVideoBtn'),
      registerVideoBtn: document.getElementById('registerVideoBtn'),
      
      // 라이브러리 요소
      folderList: document.getElementById('folderList'),
      videoGrid: document.getElementById('videoGrid'),
      
      // 모달 요소
      memoModal: document.getElementById('memoModal'),
      closeModalBtn: document.getElementById('closeModalBtn'),
      modalVideoTitle: document.getElementById('modalVideoTitle'),
      modalMemoList: document.getElementById('modalMemoList')
    };



    // 이벤트 리스너 등록
    // Safe Listener Attachment Helper
    const safeAddListener = (element, event, handler) => {
      if (element) {
        element.addEventListener(event, handler);
      } else {
        console.warn(`Element for ${event} listener not found.`);
      }
    };

    safeAddListener(this.elements.tabCurrent, 'click', () => this.switchView('current'));
    safeAddListener(this.elements.tabLibrary, 'click', () => this.switchView('library'));
    
    safeAddListener(this.elements.viewGridBtn, 'click', () => this.switchViewMode('grid'));
    safeAddListener(this.elements.viewListBtn, 'click', () => this.switchViewMode('list'));
    safeAddListener(this.elements.refreshLibraryBtn, 'click', () => {
        this.recoverMissingMetadata().then(() => this.renderLibrary());
    });
    
    safeAddListener(this.elements.addMemoBtn, 'click', () => this.addMemo());
    safeAddListener(this.elements.registerVideoBtn, 'click', () => this.registerVideoAction());
    safeAddListener(this.elements.updateVideoBtn, 'click', () => this.updateCurrentVideoMetadata());

    safeAddListener(this.elements.clearAllBtn, 'click', () => this.clearAllMemos());
    safeAddListener(this.elements.exportBtn, 'click', () => this.exportMemos());
    safeAddListener(this.elements.newFolderBtn, 'click', () => this.createNewFolder());
    if (this.elements.folderSelect) {
      this.elements.folderSelect.addEventListener('change', (e) => this.assignFolder(e.target.value));
    }

    safeAddListener(this.elements.videoGrid, 'click', (e) => this.handleLibraryClick(e));
    safeAddListener(this.elements.videoGrid, 'dragstart', (e) => this.handleDragStart(e));
    safeAddListener(this.elements.videoGrid, 'dragover', (e) => this.handleDragOver(e));
    safeAddListener(this.elements.videoGrid, 'dragleave', (e) => this.handleDragLeave(e));
    safeAddListener(this.elements.videoGrid, 'drop', (e) => this.handleDrop(e));

    // 모달 닫기
    safeAddListener(this.elements.closeModalBtn, 'click', () => this.closeModal());
    safeAddListener(this.elements.memoModal, 'click', (e) => {
      if (e.target === this.elements.memoModal) this.closeModal();
    });

    if (this.elements.memoInput) {

      this.elements.memoInput.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 'Enter') {
          this.addMemo();
        }
      });
    }


    // 제목 복구 버튼 (UI에는 없지만 전체 영상 탭 상단 등에 추가 가능 - 여기서는 라이브러리 로드 시 자동 시도 가능)
    
    // 초기 데이터 로드
    await this.loadSettings();
    await this.loadFolders();
    await this.loadVideoLibrary();
    await this.syncLegacyData(); // 기존 데이터 동기화 추가
    await this.loadCurrentVideo();

    
    // 탭 변경 및 업데이트 감지
    chrome.tabs.onActivated.addListener(() => this.loadCurrentVideo());
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (changeInfo.status === 'complete' && tab.active) {
        this.loadCurrentVideo();
      }
    });

    setInterval(() => this.updateVideoInfo(), 1000);
  }

  /**
   * 설정 로드
   */
  async loadSettings() {
    const data = await chrome.storage.local.get('settings');
    const settings = data.settings || {};
    this.viewMode = settings.viewMode || 'grid';
    this.currentView = settings.activeTab || 'current';
    this.selectedFilterId = settings.selectedFilterId || 'all';
    
    this.updateViewModeUI();
    this.switchView(this.currentView);
  }

  /**
   * 설정 저장 유틸리티
   */
  async saveSettings() {
    const data = await chrome.storage.local.get('settings');
    const settings = data.settings || {};
    settings.viewMode = this.viewMode;
    settings.activeTab = this.currentView;
    settings.selectedFilterId = this.selectedFilterId;
    await chrome.storage.local.set({ settings });
  }


  /**
   * 기존 메모 데이터를 라이브러리로 동기화
   */
  async syncLegacyData() {
    const allData = await chrome.storage.local.get(null);
    let updated = false;

    for (const key in allData) {
      // YouTube 비디오 ID (보통 11자) 패턴 확인
      if (key.length === 11 && !this.videoLibrary[key]) {
        const memos = allData[key];
        if (memos && typeof memos === 'object' && Object.keys(memos).length > 0) {
          // 라이브러리에 없는 비디오 ID인데 메모가 있는 경우
          this.videoLibrary[key] = {
            videoId: key,
            title: `저장된 영상 (${key})`, // 실제 제목은 나중에 영상을 볼 때 업데이트됨
            url: `https://www.youtube.com/watch?v=${key}`,
            thumbnail: `https://img.youtube.com/vi/${key}/mqdefault.jpg`,
            folderId: '',
            savedAt: new Date().toISOString()
          };
          updated = true;
        }
      }
    }

    if (updated) {
      await chrome.storage.local.set({ videoLibrary: this.videoLibrary });
    }
  }

  /**
   * 보기 모드 전환
   */

  async switchViewMode(mode) {
    this.viewMode = mode;
    this.updateViewModeUI();
    this.saveSettings();
    
    if (this.currentView === 'library') {
      this.renderLibrary();
    }
  }


  /**
   * 보기 모드 UI 업데이트
   */
  updateViewModeUI() {
    if (this.viewMode === 'grid') {
      this.elements.viewGridBtn.classList.add('active');
      this.elements.viewListBtn.classList.remove('active');
      this.elements.videoGrid.classList.remove('list-mode');
    } else {
      this.elements.viewGridBtn.classList.remove('active');
      this.elements.viewListBtn.classList.add('active');
      this.elements.videoGrid.classList.add('list-mode');
    }
  }


  /**
   * 라이브러리 클릭 이벤트 핸들러 (이벤트 위임)
   */
  async handleLibraryClick(e) {
    const target = e.target.closest('[data-action]');
    if (!target) {
      // 카드 자체만 클릭한 경우 네비게이션 처리 (가장 바깥쪽 .video-card 찾기)
      const card = e.target.closest('.video-card');
      if (card && card.dataset.url) {
        this.navigateToVideo(card.dataset.url, e);
      }
      return;
    }

    e.stopPropagation();
    const action = target.dataset.action;
    const videoId = target.dataset.videoId;
    const memoId = target.dataset.memoId;
    const url = target.dataset.url;

    switch (action) {
      case 'navigate':
        this.navigateToVideo(url, e);
        break;
      case 'edit-title':
        this.editVideoTitle(videoId, e);
        break;
      case 'delete-video':
        this.deleteVideoFromLibrary(videoId, e);
        break;
      case 'toggle-memos':
        this.toggleMemos(videoId, e);
        break;
      case 'delete-memo':
        this.deleteMemoInLibrary(videoId, memoId, e);
        break;
      case 'filter-folder':
        this.filterByFolder(target.dataset.folderId);
        break;
    }
  }


  /**
   * 드래그 시작 핸들러
   */
  handleDragStart(e) {
    const card = e.target.closest('.video-card');
    if (!card) return;
    
    e.dataTransfer.setData('text/plain', card.dataset.videoId);
    card.classList.add('dragging');
  }

  /**
   * 드래그 오버 핸들러 (드롭 가능 상태 지정)
   */
  handleDragOver(e) {
    e.preventDefault(); // 드롭 허용
    
    // 폴더 그룹 또는 폴더 칩에 드래그 중인 경우 피드백
    const target = e.target.closest('.folder-group, .chip');
    if (target) {
      target.classList.add('drag-over');
    }
  }

  /**
   * 드래그 리브 핸들러 (피드백 제거)
   */
  handleDragLeave(e) {
    const target = e.target.closest('.folder-group, .chip');
    if (target) {
      target.classList.remove('drag-over');
    }
  }

  /**
   * 드롭 핸들러 (데이터 업데이트 및 저장)
   */
  async handleDrop(e) {
    e.preventDefault();
    
    // 모든 드랍 피드백 제거
    document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
    
    const videoId = e.dataTransfer.getData('text/plain');
    if (!videoId) return;

    const folderGroup = e.target.closest('.folder-group');
    const folderChip = e.target.closest('.chip');
    
    let targetFolderId = null;
    
    if (folderGroup) {
      targetFolderId = folderGroup.dataset.folderId;
    } else if (folderChip) {
      targetFolderId = folderChip.dataset.folderId;
    }

    if (targetFolderId !== null && this.videoLibrary[videoId]) {
      // 'all' 필터는 이동 대상이 아님
      if (targetFolderId === 'all') {
        document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
        return;
      }
      
      this.videoLibrary[videoId].folderId = targetFolderId;
      await chrome.storage.local.set({ videoLibrary: this.videoLibrary });
      
      // 알림 및 재렌더링
      this.renderLibrary();
      this.showNotification('영상이 이동되었습니다.');
    }
    
    // 드래그 상태 초기화
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
  }


  /**
   * 뷰 전환
   */


  switchView(view) {
    this.currentView = view;
    this.saveSettings();
    
    if (view === 'current') {

      this.elements.tabCurrent.classList.add('active');
      this.elements.tabLibrary.classList.remove('active');
      this.elements.currentVideoView.style.display = 'flex';
      this.elements.libraryView.style.display = 'none';
      this.loadCurrentVideo();
    } else {
      this.elements.tabCurrent.classList.remove('active');
      this.elements.tabLibrary.classList.add('active');
      this.elements.currentVideoView.style.display = 'none';
      this.elements.libraryView.style.display = 'flex';
      this.renderLibrary();
    }
  }


  /**
   * 폴더 데이터 로드
   */
  async loadFolders() {
    const data = await chrome.storage.local.get('folders');
    this.folders = data.folders || [];
    this.renderFolderSelect();
  }

  /**
   * 라이브러리 로드
   */
  async loadVideoLibrary() {
    const data = await chrome.storage.local.get('videoLibrary');
    this.videoLibrary = data.videoLibrary || {};
  }

  /**
   * 새 폴더 생성
   */
  async createNewFolder() {
    const name = prompt('새 폴더 이름을 입력하세요:');
    if (!name) return;

    const newFolder = {
      id: 'f_' + Date.now(),
      name: name.trim()
    };

    this.folders.push(newFolder);
    await chrome.storage.local.set({ folders: this.folders });
    this.renderFolderSelect();
    this.showNotification(`폴더 '${name}' 가 생성되었습니다.`);
  }

  /**
   * 폴더 선택 드롭다운 렌더링
   */
  renderFolderSelect() {
    const html = `<option value="">📁 폴더 선택 없음</option>` + 
      this.folders.map(f => `<option value="${f.id}" ${this.currentFolderId === f.id ? 'selected' : ''}>${this.escapeHtml(f.name)}</option>`).join('');
    this.elements.folderSelect.innerHTML = html;
  }

  /**
   * 라이브러리 폴더 칩 렌더링
   */
  renderFolderChips() {
    let html = `<div class="chip ${this.selectedFilterId === 'all' ? 'active' : ''}" data-action="filter-folder" data-folder-id="all">전체</div>`;
    html += `<div class="chip ${this.selectedFilterId === '' ? 'active' : ''}" data-action="filter-folder" data-folder-id="">미분류</div>`;
    
    this.folders.forEach(f => {
      html += `<div class="chip ${this.selectedFilterId === f.id ? 'active' : ''}" data-action="filter-folder" data-folder-id="${f.id}">${this.escapeHtml(f.name)}</div>`;
    });
    
    this.elements.folderList.innerHTML = html;
  }

  /**
   * 라이브러리 폴더 필터링
   */
  filterByFolder(folderId) {
    this.selectedFilterId = folderId;
    this.saveSettings();
    this.renderLibrary();
  }


  /**
   * 현재 영상을 폴더에 할당
   */
  async assignFolder(folderId) {
    if (!this.currentVideoId) return;
    
    this.currentFolderId = folderId;
    if (!this.videoLibrary[this.currentVideoId]) {
      await this.saveVideoToLibrary();
    } else {
      this.videoLibrary[this.currentVideoId].folderId = folderId;
      await chrome.storage.local.set({ videoLibrary: this.videoLibrary });
    }
    
    // 마지막 사용 폴더 설정 저장
    const data = await chrome.storage.local.get('settings');
    const settings = data.settings || {};
    settings.lastUsedFolderId = folderId;
    await chrome.storage.local.set({ settings });
    
    this.showNotification('폴더가 지정되었습니다.');
  }


  /**
   * 누락된 제목/썸네일 복구 (OEmbed 사용)
   */
  async recoverMissingMetadata() {
    let updated = false;
    const videoIds = Object.keys(this.videoLibrary);
    
    for (const id of videoIds) {
      const video = this.videoLibrary[id];
      // 임시 제목이거나 제목이 비어있는 경우 복구 시도
      if (!video.title || video.title.includes('저장된 영상 (')) {
        try {
          const response = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`);
          if (response.ok) {
            const data = await response.json();
            video.title = data.title;
            // 썸네일도 더 고해상도로 교체 가능
            video.thumbnail = data.thumbnail_url;
            updated = true;
          }
        } catch (e) {
          console.error(`Metadata recovery failed for ${id}:`, e);
        }
      }
    }
    
    if (updated) {
      await chrome.storage.local.set({ videoLibrary: this.videoLibrary });
    }
  }

  /**
   * 현재 영상의 라이브러리 정보(제목, 썸네일 등) 강제 업데이트
   */
  async updateCurrentVideoMetadata() {
    if (!this.currentVideoId) return;
    
    await this.updateVideoInfo(); // 최 최신 제목 가져오기
    await this.saveVideoToLibrary();
    this.showNotification('영상 정보가 업데이트되었습니다. 🔄');
  }

  /**
   * 라이브러리에서 영상 삭제
   */
  async deleteVideoFromLibrary(videoId, event) {
    if (event) event.stopPropagation(); // 탭 열림 방지
    
    if (!confirm('라이브러리에서 이 영상을 삭제하시겠습니까?\n(입력한 메모는 삭제되지 않으며 다시 영상을 시청하면 라이브러리에 추가됩니다.)')) return;

    delete this.videoLibrary[videoId];
    await chrome.storage.local.set({ videoLibrary: this.videoLibrary });
    this.renderLibrary();
    this.showNotification('영상이 라이브러리에서 제거되었습니다.');
  }

  /**
   * 라이브러리 영상 제목 수정
   */
  async editVideoTitle(videoId, event) {
    if (event) event.stopPropagation();
    
    const video = this.videoLibrary[videoId];
    const newTitle = prompt('수정할 제목을 입력하세요:', video.title);
    
    if (newTitle && newTitle.trim() && newTitle !== video.title) {
      video.title = newTitle.trim();
      await chrome.storage.local.set({ videoLibrary: this.videoLibrary });
      this.renderLibrary();
      this.showNotification('제목이 수정되었습니다.');
    }
  }

  /**
   * 영상을 라이브러리에 저장
   */

  async saveVideoToLibrary() {
    if (!this.currentVideoId) return;

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;

      // 라이브러리 로드 확인
      const data = await chrome.storage.local.get('videoLibrary');
      this.videoLibrary = data.videoLibrary || {};

      const existingVideo = this.videoLibrary[this.currentVideoId] || {};

      // 정보 업데이트
      this.videoLibrary[this.currentVideoId] = {
        videoId: this.currentVideoId,
        title: this.elements.videoTitle.textContent,
        url: tab.url,
        thumbnail: `https://img.youtube.com/vi/${this.currentVideoId}/mqdefault.jpg`,
        folderId: this.currentFolderId || '',
        savedAt: existingVideo.savedAt || new Date().toISOString()
      };

      await chrome.storage.local.set({ videoLibrary: this.videoLibrary });
      
      // 만약 라이브러리 탭을 보고 있다면 즉시 재렌더링
      if (this.currentView === 'library') {
        this.renderLibrary();
      }
      
      return true;
    } catch (error) {
      console.error('saveVideoToLibrary error:', error);
      return false;
    }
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

      if (!tab || !tab.url) return;

      if (!tab.url.includes('youtube.com')) {
        this.currentVideoId = null;
        this.elements.videoTitle.textContent = '⚠️ YouTube 페이지를 열어주세요';
        this.elements.memoInput.disabled = true;
        this.elements.folderSelect.disabled = true;
        this.renderMemos();
        return;
      }

      const match = tab.url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\n?#]+)/);
      if (!match) {
        this.currentVideoId = null;
        this.elements.videoTitle.textContent = '⚠️ YouTube 비디오를 선택해주세요';
        this.elements.memoInput.disabled = true;
        this.elements.folderSelect.disabled = true;
        this.renderMemos();
        return;
      }

      const newVideoId = match[1];
      if (this.currentVideoId !== newVideoId) {
        this.currentVideoId = newVideoId;
        this.elements.memoInput.disabled = false;
        this.elements.folderSelect.disabled = false;
        
        // 라이브러리에서 소속 폴더 정보 가져오기
        const savedVideo = this.videoLibrary[newVideoId];
        if (savedVideo) {
          this.currentFolderId = savedVideo.folderId || '';
        } else {
          // 신규 영상이면 마지막 사용했던 폴더를 기본값으로 제안
          const data = await chrome.storage.local.get('settings');
          this.currentFolderId = data.settings?.lastUsedFolderId || '';
        }
        this.renderFolderSelect();

        
        await this.loadMemos();
      }

      await this.updateVideoInfo();
    } catch (error) {
      console.error('Error loading video:', error);
    }
  }


  /**
   * 비디오 정보 업데이트 (제목, 시간 등)
   */
  async updateVideoInfo() {
    if (!this.currentVideoId) return;

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;

      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const video = document.querySelector('video');
          const title = document.querySelector('h1.title yt-formatted-string')?.textContent ||
                        document.querySelector('yt-formatted-string.style-scope.yt-formatted-string')?.textContent ||
                        document.title;
          return {
            title: title.replace(' - YouTube', ''),
            currentTime: video ? video.currentTime : 0,
            duration: video ? video.duration : 0
          };
        }
      });

      if (results && results[0] && results[0].result) {
        const info = results[0].result;
        this.elements.videoTitle.textContent = (info.title || 'YouTube 영상');
        this.elements.currentTime.textContent = this.formatTime(info.currentTime);
        this.elements.videoDuration.textContent = ' / ' + this.formatTime(info.duration);
      }



    } catch (e) {
      // 스크립트 실행 실패 (권한 문제 등)는 무시
    }
  }

  /**
   * 시간을 MM:SS 형식으로 변환
   */
  formatTime(seconds) {
    if (!seconds) return '00:00';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }

  /**
   * 라이브러리 렌더링
   */
  async renderLibrary() {
    await this.loadFolders();
    await this.loadVideoLibrary();

    const videoIds = Object.keys(this.videoLibrary);
    if (videoIds.length === 0) {
      this.elements.videoGrid.innerHTML = '<p class="empty-state">저장된 영상이 없습니다</p>';
      return;
    }

    // 상단 폴더 칩 렌더링
    this.renderFolderChips();

    // 폴더별 그룹핑 및 필터링
    const grouped = { '': [] };
    this.folders.forEach(f => grouped[f.id] = []);
    
    videoIds.forEach(id => {
      const video = this.videoLibrary[id];
      const fId = video.folderId || '';
      
      // 필터링 로직 적용
      if (this.selectedFilterId !== 'all' && fId !== this.selectedFilterId) return;

      if (grouped[fId]) grouped[fId].push(video);
      else grouped[''].push(video);
    });


    let html = '';
    
    // 폴더별로 렌더링
    for (const [fId, videos] of Object.entries(grouped)) {
      if (videos.length === 0) continue;
      
      const folderName = fId === '' ? '미분류' : (this.folders.find(f => f.id === fId)?.name || '알 수 없는 폴더');
      
      html += `<div class="folder-group" data-folder-id="${fId}">`;
      html += `<h3 class="folder-group-title">${folderName} (${videos.length})</h3>`;
      
      for (const video of videos) {
        // 해당 영상의 메모 데이터 가져오기
        const memoData = await chrome.storage.local.get(video.videoId);
        const memos = memoData[video.videoId] || {};
        const memoCount = Object.keys(memos).length;

        html += `
          <div class="video-card" id="card_${video.videoId}" data-url="${video.url}" data-video-id="${video.videoId}" draggable="true">
            <div class="video-thumb" style="background-image: url('${video.thumbnail}')"></div>
            <div class="video-card-info">
              <h4 class="video-card-title">${this.escapeHtml(video.title)}</h4>
              <p class="video-card-meta">${new Date(video.savedAt).toLocaleDateString()} • 메모 ${memoCount}개</p>
              
               <button class="memo-preview-toggle" data-action="toggle-memos" data-video-id="${video.videoId}">
                <span>메모 리스트 보기</span> 🔍
              </button>

              <div class="video-card-actions">
                <button class="action-btn" data-action="edit-title" data-video-id="${video.videoId}" title="제목 수정">✏️</button>
                <button class="action-btn delete" data-action="delete-video" data-video-id="${video.videoId}" title="라이브러리 삭제">🗑️</button>
              </div>
            </div>
          </div>
        `;
      }
      html += `</div>`; // .folder-group 끝
    }

    this.elements.videoGrid.innerHTML = html;
  }



  /**
   * 메모 미리보기 리스트 렌더링
   */
  renderMemoPreviews(videoId, memos, videoUrl) {
    const memoIds = Object.keys(memos).sort((a, b) => (memos[a].seconds || 0) - (memos[b].seconds || 0));
    if (memoIds.length === 0) return '<p class="empty-memo-msg">저장된 메모가 없습니다</p>';

    return memoIds.map(id => {
      const memo = memos[id];
      return `
        <div class="memo-preview-item">
          <div class="memo-preview-header">
            <span class="memo-preview-time" data-action="navigate" data-url="${videoUrl}&t=${memo.seconds}">📍 ${memo.timestamp}</span>
            <button class="btn-delete-mini" data-action="delete-memo" data-video-id="${videoId}" data-memo-id="${id}" title="메모 삭제">×</button>
          </div>
          <div class="memo-preview-body" data-action="navigate" data-url="${videoUrl}&t=${memo.seconds}">
            ${this.escapeHtml(memo.text)}
          </div>
        </div>
      `;
    }).join('');
  }



  /**
   * 라이브러리에서 직접 메모 삭제
   */
  async deleteMemoInLibrary(videoId, memoId, event) {
    if (event) event.stopPropagation();
    if (!confirm('이 메모를 삭제하시겠습니까?')) return;

    const data = await chrome.storage.local.get(videoId);
    const memos = data[videoId] || {};
    delete memos[memoId];
    
    await chrome.storage.local.set({ [videoId]: memos });
    this.showNotification('메모가 삭제되었습니다.');
    
    // 모달이 열려있다면 모달 내용 갱신
    if (this.elements.memoModal.classList.contains('active')) {
      const video = this.videoLibrary[videoId];
      this.elements.modalMemoList.innerHTML = this.renderMemoPreviews(videoId, memos, video ? video.url : '');
    }
    
    this.renderLibrary();
  }


  /**
   * 메모 리스트 모달 열기
   */
  async toggleMemos(videoId, event) {
    if (event) event.stopPropagation();
    
    const video = this.videoLibrary[videoId];
    if (!video) return;

    // 데이터 가져오기
    const memoData = await chrome.storage.local.get(videoId);
    const memos = memoData[videoId] || {};

    // 모달 내용 셋팅
    this.elements.modalVideoTitle.textContent = video.title;
    this.elements.modalMemoList.innerHTML = this.renderMemoPreviews(videoId, memos, video.url);
    
    // 모달 표시
    this.elements.memoModal.classList.add('active');
  }

  /**
   * 모달 닫기
   */
  closeModal() {
    this.elements.memoModal.classList.remove('active');
  }



  /**
   * 영상으로 이동
   */
  async navigateToVideo(url, event) {
    if (event) event.stopPropagation();
    try {
      // 모달이 열려있다면 닫기
      this.closeModal();
      
      // 현재 탭이 YouTube이고 같은 영상이면 시간만 이동 시도

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.url && url.includes(new URL(tab.url).searchParams.get('v'))) {
        const timeMatch = url.match(/[?&]t=(\d+)/);
        if (timeMatch) {
          await this.seekTo(parseInt(timeMatch[1]));
          return;
        }
      }
    } catch(e) {}
    
    await chrome.tabs.create({ url });
  }


  /**
   * 저장된 메모 로드
   */
  async loadMemos() {
    if (!this.currentVideoId) return;
    const data = await chrome.storage.local.get(this.currentVideoId);
    this.memos = data[this.currentVideoId] || {};
    this.renderMemos();
  }



  /**
   * 메모 추가
   */
  async addMemo() {
    const text = this.elements.memoInput.value.trim();
    if (!text || !this.currentVideoId) return;

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const video = document.querySelector('video');
          return video ? Math.floor(video.currentTime) : 0;
        }
      });

      const videoTime = (results && results[0]) ? results[0].result : 0;
      const formattedTime = this.formatTime(videoTime);

      // 메모 객체 생성
      const memoId = Date.now().toString();
      this.memos[memoId] = {
        id: memoId,
        text: text,
        timestamp: formattedTime,
        seconds: videoTime,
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

    } catch (error) {
      console.error('Error adding memo:', error);
    }
  }

  /**
   * 유튜브 등록 버튼 액션
   */
  async registerVideoAction() {
    try {
      if (!this.currentVideoId) {
        this.showNotification('⚠️ 유튜브 영상을 찾을 수 없습니다.');
        return;
      }
      
      const success = await this.saveVideoToLibrary();
      if (success) {
        this.showNotification('라이브러리에 등록되었습니다! 📚');
        // 라이브러리 탭으로 이동할지 고민... 일단 현재 뷰 유지
      } else {
        this.showNotification('❌ 등록 중 오류가 발생했습니다.');
      }
    } catch (error) {
      console.error('registerVideoAction error:', error);
      this.showNotification('❌ 등록에 실패했습니다.');
    }
  }



  /**
   * 비디오 시간 이동
   */
  async seekTo(seconds) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (s) => {
          const video = document.querySelector('video');
          if (video) video.currentTime = s;
        },
        args: [seconds]
      });
    } catch (e) {
      console.error('Seek error:', e);
    }
  }

  /**
   * 메모 삭제
   */
  async deleteMemo(memoId) {
    if (!confirm('메모를 삭제하시겠습니까?')) return;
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
    if (!this.currentVideoId) return;
    if (confirm('정말 모든 메모를 삭제하시겠습니까?')) {
      this.memos = {};
      await chrome.storage.local.set({
        [this.currentVideoId]: this.memos,
      });
      
      // 영상 자체가 라이브러리에 있으면 메모가 0개여도 남겨둘지 고민... 
      // 여기서는 메모만 삭제하는 것으로 유지
      
      this.renderMemos();
      this.showNotification('모든 메모가 삭제되었습니다');
    }
  }

  /**
   * 메모 목록 렌더링
   */
  renderMemos() {
    if (!this.currentVideoId) {
      this.elements.memosList.innerHTML = '<p class="empty-state">YouTube 비디오를 열어서 메모를 시작하세요</p>';
      return;
    }

    const memoIds = Object.keys(this.memos).sort((a, b) => {
        return (this.memos[a].seconds || 0) - (this.memos[b].seconds || 0);
    });

    if (memoIds.length === 0) {
      this.elements.memosList.innerHTML = '<p class="empty-state">저장된 메모가 없습니다</p>';
      return;
    }

    this.elements.memosList.innerHTML = '';
    memoIds.forEach(id => {
      const memo = this.memos[id];
      const memoItem = document.createElement('div');
      memoItem.className = 'memo-item';
      
      const content = document.createElement('div');
      content.className = 'memo-content';
      
      const p = document.createElement('p');
      p.className = 'memo-text';
      p.textContent = memo.text;
      
      const timeSpan = document.createElement('span');
      timeSpan.className = 'memo-time';
      timeSpan.style.cursor = 'pointer';
      timeSpan.style.color = '#667eea';
      timeSpan.style.textDecoration = 'underline';
      timeSpan.textContent = `📍 ${memo.timestamp}`;
      timeSpan.onclick = () => this.seekTo(memo.seconds);
      
      content.appendChild(p);
      content.appendChild(timeSpan);
      
      const delBtn = document.createElement('button');
      delBtn.className = 'btn-delete';
      delBtn.innerHTML = '🗑️';
      delBtn.onclick = () => this.deleteMemo(id);
      
      memoItem.appendChild(content);
      memoItem.appendChild(delBtn);
      
      this.elements.memosList.appendChild(memoItem);
    });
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
      videoTitle: this.elements.videoTitle.textContent,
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
      notification.style.opacity = '0';
      notification.style.transition = 'opacity 0.5s ease';
      setTimeout(() => notification.remove(), 500);
    }, 2000);
  }
}

// 앱 초기화 헬퍼
function initApp() {
  if (!window.manager) {
    window.manager = new YouTubeMemoManager();
  }
}

// 즉시 실행 또는 DOM 완료 후 실행
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}


