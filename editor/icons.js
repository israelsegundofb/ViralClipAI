const paths={
  cut:'M8.5 8.5 21 21M8.5 15.5 21 3M5.6 10a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7m0 11a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7',
  magic:'M10 3 12.5 10 20 12l-7.5 2L10 21l-2-7-6-2 6-2zM19 2v5m-2.5-2.5h5M19 17v5m-2.5-2.5h5',
  type:'M4 7V4h16v3M12 4v16m-4 0h8',upload:'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
  download:'M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5',undo:'M4 5v7h7M4 12c6-10 16-7 16 6',redo:'M20 5v7h-7m7 0C14 2 4 5 4 18',
  arrow:'M6 18 18 6M6 6h12v12',phone:'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M11 19h2',
  film:'M3 4h18v16H3zM3 9h18M8 4v5m8-5v5M3 15h18m-5 0v5m-8-5v5',full:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  play:'M6 3v18l14-9Z',pause:'M5 4h4v16H5zM15 4h4v16h-4z',back:'M5 5v14M19 5 8 12l11 7z',forward:'M19 5v14M5 5l11 7-11 7z',
  sound:'M3 10v4m4-9v14m5-17v20m5-16v12m4-8v4',mic:'M12 15c-2 0-4-2-4-4V6a4 4 0 1 1 8 0v5c0 2-2 4-4 4M4 11a8 8 0 0 0 16 0M12 19v3m-3 0h6',
  bolt:'M14 2 4 14h7l-1 8L20 10h-7z',info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.4',
  speech:'M3 4h18v14H9l-5 4v-4H3zM7 10v2m5-5v8m5-5v2',layers:'M3 4h18v6H3zM3 14h11v6H3zm15 0h3v6h-3z',
  focus:'M4 3v18M20 3v18M8 12h8M10 9l-3 3 3 3m4-6 3 3-3 3',plus:'M5 12h14M12 5v14',x:'M6 6l12 12M18 6 6 18'
}
export const icon=n=>'<i><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="'+paths[n]+'"/></svg></i>'
document.querySelectorAll('[data-i]').forEach(el=>{el.innerHTML=icon(el.dataset.i)})
