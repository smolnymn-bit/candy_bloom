/* Conservative, opt-in viewport adaptation for the isolated review stand. */
(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const visible = element => !!element && getComputedStyle(element).display !== 'none' && element.getClientRects().length > 0;
  const number = value => Number.parseFloat(value) || 0;
  let frame = 0;
  let settleTimer = 0;
  let panelInputActive = false;
  let panelInputTimer = 0;
  let pendingFit = false;

  function viewportHeight() {
    return window.visualViewport?.height || window.innerHeight;
  }

  function contentBox(element) {
    const style = getComputedStyle(element);
    return {
      width: Math.max(0, element.clientWidth - number(style.paddingLeft) - number(style.paddingRight)),
      height: Math.max(0, element.clientHeight - number(style.paddingTop) - number(style.paddingBottom))
    };
  }

  function modeFor(width, height) {
    if (height <= 620 && width >= 600) return 'landscape';
    if (width <= 760) return 'mobile';
    if (width <= 1030) return 'tablet';
    return 'desktop';
  }

  function clearPanelStyles() {
    document.querySelectorAll('section.panel').forEach(panel => {
      panel.style.removeProperty('max-height');
      panel.style.removeProperty('flex');
      panel.classList.remove('panel-scrollable');
    });
    document.querySelectorAll('.left-sidebar>*,.right-sidebar>*').forEach(element => element.style.removeProperty('flex'));
  }

  function resetAdapter() {
    delete root.dataset.layoutFit;
    delete root.dataset.layoutMode;
    root.style.removeProperty('--board-size');
    clearPanelStyles();
  }

  function fitWheel() {
    const short = root.dataset.layoutShort === 'true';
    const ultra = root.dataset.layoutUltra === 'true';
    if (!short) {
      ['--wheel-size', '--wheel-label-offset', '--wheel-hub-size', '--wheel-hub-font', '--wheel-icon-size', '--wheel-border-size', '--wheel-margin', '--wheel-bottom-margin'].forEach(property => root.style.removeProperty(property));
      return;
    }
    const width = window.innerWidth;
    const height = viewportHeight();
    let size = width <= 480 ? 170 : 190;
    if (ultra) size = 140;
    if (height < 430) size = 120;
    if (height < 350) size = 104;
    size = Math.max(96, size);
    root.style.setProperty('--wheel-size', `${size}px`);
    root.style.setProperty('--wheel-label-offset', `${Math.round(size * 0.32)}px`);
    root.style.setProperty('--wheel-hub-size', `${Math.max(24, Math.round(size * 0.21))}px`);
    root.style.setProperty('--wheel-hub-font', `${Math.max(0.8, size / 110).toFixed(2)}rem`);
    root.style.setProperty('--wheel-icon-size', `${Math.max(16, Math.round(size * 0.135))}px`);
    root.style.setProperty('--wheel-border-size', ultra ? '6px' : '9px');
    root.style.setProperty('--wheel-margin', ultra ? '4px' : '8px');
    root.style.setProperty('--wheel-bottom-margin', ultra ? '6px' : '12px');
  }

  function fitPanels(sidebar) {
    if (!visible(sidebar)) return;
    const panels = [...sidebar.children].filter(element => element.matches('section.panel') && visible(element));
    if (!panels.length) return;
    const children = [...sidebar.children].filter(visible);
    const panelSet = new Set(panels);
    children.forEach(element => { element.style.flex = '0 0 auto'; });

    const style = getComputedStyle(sidebar);
    const box = contentBox(sidebar);
    const gap = number(style.rowGap);
    const gaps = gap * Math.max(0, children.length - 1);
    const otherHeight = children.filter(element => !panelSet.has(element)).reduce((total, element) => {
      const elementStyle = getComputedStyle(element);
      return total + element.getBoundingClientRect().height + number(elementStyle.marginTop) + number(elementStyle.marginBottom);
    }, 0);
    const natural = panels.map(panel => panel.getBoundingClientRect().height);
    const naturalTotal = natural.reduce((total, height) => total + height, 0);
    const available = box.height - otherHeight - gaps;
    if (naturalTotal <= available || available <= 0) return;

    // Keep the gift card at its natural height whenever possible. Only the
    // panels that actually overflow are shortened; their contents remain
    // reachable through their own scrollbar instead of being hidden.
    const heights = natural.slice();
    let excess = naturalTotal - available;
    const order = panels.map((_, index) => index).sort((a, b) => {
      const aGift = panels[a].classList.contains('gift-panel') ? 1 : 0;
      const bGift = panels[b].classList.contains('gift-panel') ? 1 : 0;
      return aGift - bGift || a - b;
    });
    for (const index of order) {
      if (excess <= 0) break;
      const minimum = panels[index].classList.contains('gift-panel') ? natural[index] : Math.min(natural[index], 120);
      const reduction = Math.min(Math.max(0, heights[index] - minimum), excess);
      heights[index] -= reduction;
      excess -= reduction;
    }
    if (excess > 0) {
      // Extremely short desktop windows: use the remaining space evenly,
      // without removing any controls or artwork.
      const floor = 64;
      let reducible = heights.reduce((total, height, index) => total + Math.max(0, height - floor), 0);
      if (reducible > 0) {
        const ratio = Math.min(1, excess / reducible);
        heights = heights.map(height => Math.max(floor, height - (height - floor) * ratio));
      }
    }

    panels.forEach((panel, index) => {
      const height = Math.max(48, Math.floor(heights[index]));
      panel.style.flex = '0 0 auto';
      if (height < natural[index] - 1) panel.style.maxHeight = `${height}px`;
    });
    panels.forEach(panel => {
      panel.classList.toggle('panel-scrollable', panel.scrollHeight > panel.clientHeight + 1);
    });
  }

  function fitBoard() {
    const column = $('.game-column');
    const board = $('.board-wrap');
    if (!visible(column) || !visible(board)) return;
    const style = getComputedStyle(column);
    const box = contentBox(column);
    let availableHeight = box.height;
    let availableWidth = box.width;

    if (root.dataset.layoutMode === 'landscape') {
      const columns = style.gridTemplateColumns.split(' ').map(number).filter(value => value > 0);
      const gap = number(style.columnGap);
      if (columns.length >= 2) availableWidth = Math.max(0, box.width - columns[0] - gap);
    } else {
      const siblings = [...column.children].filter(element => element !== board && visible(element));
      const used = siblings.reduce((total, element) => {
        const elementStyle = getComputedStyle(element);
        return total + element.getBoundingClientRect().height + number(elementStyle.marginTop) + number(elementStyle.marginBottom);
      }, 0);
      availableHeight -= used;
    }

    const size = Math.max(80, Math.floor(Math.min(availableHeight, availableWidth)));
    root.style.setProperty('--board-size', `${size}px`);
  }

  function notePanelInput(event) {
    if (!event.target.closest?.('section.panel')) return;
    panelInputActive = true;
    clearTimeout(panelInputTimer);
    // Keep layout measurement away from native wheel/touch scrolling. The
    // browser must be allowed to apply the scroll before we measure again.
    panelInputTimer = setTimeout(() => {
      panelInputActive = false;
      if (pendingFit) {
        pendingFit = false;
        schedule();
      }
    }, 450);
  }

  function fit() {
    if (panelInputActive) {
      pendingFit = true;
      return;
    }
    pendingFit = false;
    const width = window.innerWidth;
    const height = viewportHeight();
    // Measuring the natural layout temporarily removes the panel scroll
    // containers. Remember their positions so a click or content update does
    // not throw away the user's place in a panel.
    const panelScroll = new Map([...document.querySelectorAll('section.panel')].map(panel => [panel, panel.scrollTop]));
    const restorePanelScroll = () => panelScroll.forEach((top, panel) => {
      if (!panel.isConnected) return;
      panel.scrollTop = Math.min(top, Math.max(0, panel.scrollHeight - panel.clientHeight));
    });
    root.dataset.layoutShort = height < 700 ? 'true' : 'false';
    root.dataset.layoutTight = height < 600 ? 'true' : 'false';
    root.dataset.layoutUltra = height < 520 ? 'true' : 'false';
    fitWheel();

    // Always measure the untouched layout first. A phone that already fits
    // must retain its original spacing, artwork and modal proportions.
    resetAdapter();
    const naturalHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    const naturalWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    if (naturalHeight <= height + 1 && naturalWidth <= width + 1) {
      clearTimeout(settleTimer);
      restorePanelScroll();
      return;
    }

    root.dataset.layoutFit = 'true';
    root.dataset.layoutMode = modeFor(width, height);
    document.querySelectorAll('.left-sidebar,.right-sidebar').forEach(fitPanels);
    fitBoard();
    // Flex layout settles after the first board-size write on short phones.
    // Read the constrained column once more so its content cannot be clipped.
    fitBoard();
    restorePanelScroll();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      if (root.dataset.layoutFit === 'true') {
        fitBoard();
        restorePanelScroll();
      }
    }, 60);
  }

  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      fit();
    });
  }

  window.addEventListener('resize', schedule);
  window.addEventListener('load', schedule);
  window.addEventListener('native-window', schedule);
  document.addEventListener('fullscreenchange', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  document.addEventListener('input', schedule);
  document.addEventListener('change', schedule);
  // Native wheel and touch scrolling must finish before the adapter measures
  // the layout. This also covers a mouse wheel used while a touch is active.
  document.addEventListener('wheel', notePanelInput, {passive: true});
  document.addEventListener('touchstart', notePanelInput, {passive: true});
  document.addEventListener('touchmove', notePanelInput, {passive: true});
  document.addEventListener('touchend', notePanelInput, {passive: true});
  document.addEventListener('touchcancel', notePanelInput, {passive: true});
  // Do not measure on clicks inside a scrollable panel. The temporary natural
  // layout pass can otherwise clamp a native wheel/touch scroll position.
  document.addEventListener('click', event => {
    if (!event.target.closest?.('section.panel')) schedule();
  });

  const mutations = new MutationObserver(schedule);
  ['.left-sidebar', '.right-sidebar', '#modalContent'].forEach(selector => {
    const element = $(selector);
    if (element) mutations.observe(element, {childList: true, subtree: true, characterData: true});
  });
  window.CandyLayout = {fit: schedule, refresh: fit};
  fit();
  setTimeout(schedule, 0);
})();
