// Πολύχρωμα εικονίδια του Papyros (δικός μας σχεδιασμός, πλέγμα 24×24).
// Ρόλοι: b = γέμισμα, p = χαρτί (λευκό με περίγραμμα), w = λευκή λεπτομέρεια,
// c = χρωματιστή γραμμή, n = ουδέτερη γραμμή (χρώμα κειμένου).
const PAGE = 'M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z';
const FOLD = 'M14 2v5h5';
const BLUE = '#378ADD', GREEN = '#1D9E75', VIOLET = '#7F77DD', RED = '#E24B4A', ORANGE = '#D85A30', GRAY = '#888780', AMBER = '#EF9F27', PINK = '#D4537E', INK = 'var(--text)';

const I = {
  FolderOpen: [['b', 'M3 6a2 2 0 0 1 2-2h4.5l2 2H19a2 2 0 0 1 2 2v2H3z', '#C27C12'], ['b', 'M2.6 10h18.8l-1.6 8.3A2 2 0 0 1 17.8 20H5.2a2 2 0 0 1-2-1.7z', '#F2B84B']],
  Save: [['b', 'M5 3h11l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', BLUE], ['w', 'M8 3.5V8h7V3.5M7 20.5V15h10v5.5']],
  Printer: [['p', 'M7 3h10v6H7z', GRAY], ['b', 'M6 9h12a3 3 0 0 1 3 3v5h-3.5v-3h-11v3H3v-5a3 3 0 0 1 3-3z', '#5F5E5A'], ['p', 'M7 14h10v7H7z', GRAY], ['b', 'M17 11.2h1.6v1.6H17z', '#97C459']],
  Undo2: [['c', 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', VIOLET]],
  Redo2: [['c', 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', VIOLET]],
  ZoomIn: [['c', 'M15.5 15.5 21 21', GREEN], ['b', 'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', GREEN], ['w', 'M7.5 10.5h6M10.5 7.5v6']],
  ZoomOut: [['c', 'M15.5 15.5 21 21', GREEN], ['b', 'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', GREEN], ['w', 'M7.5 10.5h6']],
  MousePointer2: [['b', 'M5 3l14 7-6.2 2.1L10.5 18z', INK]],
  TextCursor: [['b', 'M4 8.5h16v7H4z', '#9FE1CB'], ['c', 'M9 4h6M9 20h6M12 4v16', GREEN]],
  Pencil: [['c', 'M4 21h9', GRAY], ['b', 'M15.5 3.5l5 5L10 19H5v-5z', ORANGE], ['w', 'M13 6l5 5']],
  Type: [['b', 'M5 4h14v4h-5v12h-4V8H5z', GREEN]],
  Highlighter: [['c', 'M4 21h11', '#FAC775'], ['b', 'M14.5 3.5l6 6-8 8H8.5v-4z', AMBER], ['w', 'M12 6l6 6']],
  PenLine: [['b', 'M16 3l5 5L9 20l-6 1 1-6z', PINK], ['w', 'M13.5 5.5l5 5']],
  Square: [['c', 'M5 6h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z', BLUE]],
  Circle: [['c', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', BLUE]],
  Minus: [['c', 'M5 19 19 5', BLUE]],
  MoveUpRight: [['c', 'M5 19 19 5M10 5h9v9', BLUE]],
  Eraser: [['c', 'M11 20.5h10', GRAY], ['b', 'M9 20.5 3 14.5 14 3.5l7 7-10 10z', '#F0997B'], ['w', 'M8.5 9l7 7']],
  StickyNote: [['b', 'M5 3h14a2 2 0 0 1 2 2v9l-7 7H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', AMBER], ['b', 'M14 21v-5a2 2 0 0 1 2-2h5z', '#BA7517'], ['w', 'M7 8h10M7 11.5h6']],
  Image: [['b', 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', '#5DCAA5'], ['b', 'M3 17l5-5 4 4 3-3 6 6v.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5z', '#0F6E56'], ['b', 'M15.5 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', '#FAC775']],
  Signature: [['c', 'M3 21h18', GRAY], ['c', 'M3 16c3-7 5-10 7-10s-1 9 1 9 3-5 5-5 1 4 5 4', '#534AB7']],
  Stamp: [['c', 'M5 21h14', GRAY], ['b', 'M10 14V9.5a2 2 0 1 1 4 0V14h3.5a1 1 0 0 1 1 .8L19 18H5l.5-3.2a1 1 0 0 1 1-.8z', RED]],
  RotateCcw: [['c', 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5', VIOLET]],
  RotateCw: [['c', 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5', VIOLET]],
  Trash2: [['b', 'M5 6h14l-1.2 14a1.5 1.5 0 0 1-1.5 1.4H7.7a1.5 1.5 0 0 1-1.5-1.4z', RED], ['c', 'M3 6h18M9 6V3h6v3', RED], ['w', 'M10 10.5v7M14 10.5v7']],
  Copy: [['b', 'M9 3h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', '#85B7EB'], ['b', 'M5 7h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', BLUE]],
  FilePlus2: [['p', PAGE, GREEN], ['c', FOLD, GREEN], ['c', 'M8.5 14.5h7M12 11v7', GREEN]],
  Combine: [['b', 'M9 2h7l4 4v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', '#AFA9EC'], ['b', 'M5 6h7l4 4v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z', VIOLET], ['w', 'M6.5 15h6M9.5 12v6']],
  FileOutput: [['p', 'M6 2h8l5 5v3M19 18v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', ORANGE], ['c', 'M10 14h11M18 11l3 3-3 3', ORANGE]],
  FileText: [['p', PAGE, BLUE], ['c', FOLD, BLUE], ['c', 'M8 12h8M8 15.5h8M8 19h5', BLUE]],
  FileImage: [['p', PAGE, GREEN], ['c', FOLD, GREEN], ['b', 'M7 19l3-3.5 2.5 2.5 1.5-1.5L17 19z', GREEN], ['b', 'M9.5 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z', AMBER]],
  FileDown: [['p', PAGE, GRAY], ['c', FOLD, GRAY], ['c', 'M12 10.5v8M8.5 15l3.5 3.5 3.5-3.5', GRAY]],
  Minimize2: [['c', 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7', ORANGE]],
  Scissors: [['c', 'M8.5 8.5 20 20M8.5 15.5 20 4', GRAY], ['b', 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', RED]],
  Settings: [['b', 'M10.3 2h3.4l.6 2.6 2 .9 2.3-1.4 2.4 2.4-1.4 2.3.9 2 2.6.6v3.4l-2.6.6-.9 2 1.4 2.3-2.4 2.4-2.3-1.4-2 .9-.6 2.6h-3.4l-.6-2.6-2-.9-2.3 1.4-2.4-2.4 1.4-2.3-.9-2L2 13.7v-3.4l2.6-.6.9-2-1.4-2.3 2.4-2.4 2.3 1.4 2-.9z', GRAY], ['b', 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', '#fff']],
  Search: [['c', 'M15.5 15.5 21 21', GREEN], ['b', 'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', '#9FE1CB'], ['c', 'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', GREEN]],
  PanelLeft: [['b', 'M5 4h4v16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', '#85B7EB'], ['n', 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16']],
  Moon: [['b', 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z', VIOLET]],
  Sun: [['b', 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z', AMBER], ['c', 'M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4', AMBER]],
  Menu: [['n', 'M4 6h16M4 12h16M4 18h16']],
  Maximize: [['c', 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', GRAY]],
  ArrowLeftRight: [['c', 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4', GRAY]],
  Hand: [['b', 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V12V8.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1.2a6 6 0 0 1-4.6-2.2L4.6 15.6a1.6 1.6 0 0 1 2.4-2.1z', '#F0997B']],
  ImageEdit: [['b', 'M5 3h12a2 2 0 0 1 2 2v6l-8 8H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', '#5DCAA5'], ['b', 'M3 15l4-4 4 4-4 4H5a2 2 0 0 1-2-2z', '#0F6E56'], ['b', 'M19.5 11.5l3 3-7 7h-3v-3z', ORANGE]],
  Redact: [['p', PAGE, GRAY], ['b', 'M6.5 10h11v3.2h-11zM6.5 15.5h8v3h-8z', '#2C2C2A']],
  Crop: [['c', 'M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14', ORANGE]],
  Grid: [['b', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z', VIOLET], ['b', 'M14 14h6v6h-6z', AMBER]],
  Hash: [['c', 'M9 3 7 21M17 3l-2 18M4 8.5h17M3 15.5h17', BLUE]],
  Header: [['p', PAGE, BLUE], ['b', 'M6.5 4.5h7v3h-7zM7 17.5h10v2H7z', BLUE]],
  Droplet: [['b', 'M12 2.5s7 7.3 7 12a7 7 0 0 1-14 0c0-4.7 7-12 7-12z', '#85B7EB'], ['w', 'M9 15.5a3 3 0 0 0 3 3']],
  Barcode: [['c', 'M4 5v14M7 5v14M11 5v14M14 5v14M18 5v14M20.5 5v14', '#444441']],
  Compare: [['b', 'M3 4h7v16H3z', '#85B7EB'], ['b', 'M14 4h7v16h-7z', '#F5C4B3'], ['c', 'M12 2v20', GRAY]],
  Form: [['p', PAGE, VIOLET], ['b', 'M7 11h2.5v2.5H7zM7 16h2.5v2.5H7z', VIOLET], ['c', 'M12 12.2h4.5M12 17.2h4.5', VIOLET]],
  Lock: [['c', 'M8 11V7a4 4 0 0 1 8 0v4', GRAY], ['b', 'M5 11h14v10H5z', AMBER], ['w', 'M12 15v2.5']],
  Shield: [['b', 'M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5z', GREEN], ['w', 'M8.5 12l2.5 2.5 4.5-5']],
  Info: [['b', 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19z', BLUE], ['w', 'M12 11v6M12 7.5v.5']],
  BookOpen: [['b', 'M2.5 5c3-1 6-1 9 1v14c-3-2-6-2-9-1z', '#85B7EB'], ['b', 'M21.5 5c-3-1-6-1-9 1v14c3-2 6-2 9-1z', BLUE]],
  Replace: [['b', 'M4 3h7l3 3v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 4 13z', '#85B7EB'], ['b', 'M10 9.5h7l3 3v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 10 19.5z', BLUE], ['c', 'M16 4.5h2.5a1.5 1.5 0 0 1 1.5 1.5v2M8 19.5H5.5A1.5 1.5 0 0 1 4 18v-2', BLUE]],
  Files: [['b', 'M9 2h8l4 4v11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', '#85B7EB'], ['b', 'M5 6h8l3 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z', BLUE]],
  Bookmark: [['b', 'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z', RED]],
  Comment: [['b', 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', AMBER], ['w', 'M7 9h10M7 13h6']],
  Paperclip: [['c', 'M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9', GRAY]],
  Plus: [['c', 'M12 5v14M5 12h14', GREEN]],
  Underline: [['c', 'M7 4v7a5 5 0 0 0 10 0V4', '#185FA5'], ['c', 'M5 21h14', BLUE]],
  Strike: [['c', 'M16.5 6.5C15.8 5 14.1 4 12 4c-2.8 0-4.6 1.5-4.6 3.5 0 4.5 9.2 3 9.2 8 0 2.2-2 3.5-4.6 3.5-2.4 0-4.3-1.2-4.9-3', '#444441'], ['c', 'M3.5 12h17', RED]],
  Cad: [['b', 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', '#185FA5'], ['w', 'M6.5 17.5l11-11M6.5 9a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 13h4.5v4.5H13z']],
  Ruler: [['b', 'M2.5 15.5L15.5 2.5l6 6-13 13z', AMBER], ['w', 'M7 11l1.8 1.8M9.8 8.2l2.6 2.6M12.6 5.4l1.8 1.8M6 15.8l1.6 1.6']],
  Link: [['c', 'M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7l1.5-1.5', BLUE]],
  FieldText: [['b', 'M3 7h18v10H3z', '#B5D4F4'], ['c', 'M3 7h18v10H3zM7 10v4M6 10h2M6 14h2', BLUE]],
  Background: [['b', 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', '#FAC775'], ['w', 'M7 8h10M7 12h10M7 16h6']],
  SearchRedact: [['b', 'M3 5h10v4H3zM3 12h7v4H3z', '#2C2C2A'], ['c', 'M20.5 20.5l-3-3M15 11.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', RED]],
  Excel: [['b', 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', '#1D6F42'], ['w', 'M8 8l8 8M16 8l-8 8']],
  Slides: [['b', 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', '#C43E1C'], ['w', 'M9 17V7h3.5a3 3 0 0 1 0 6H9']],
  OCR: [['c', 'M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3', VIOLET], ['b', 'M7 7h10v2.6h-3.6V17h-2.8V9.6H7z', VIOLET]],
  ChevronUp: [['n', 'M6 15l6-6 6 6']],
  ChevronDown: [['n', 'M6 9l6 6 6-6']],
  X: [['n', 'M6 6l12 12M18 6 6 18']],
  Gap: [['c', 'M4 4h16M4 8h16M4 16h16M4 20h16', GRAY], ['c', 'M12 9.5v5M10 11.5l2-2 2 2M10 12.5l2 2 2-2', GREEN]],
  PageBreak: [['b', 'M5 2h14v7H5zM5 15h14v7H5z', '#B5D4F4'], ['c', 'M2 12h3M8 12h3M13 12h3M19 12h3', BLUE]],
  Perimeter: [['c', 'M4 18 7 5l11 3 2 10z', ORANGE], ['c', 'M4 18h.01M7 5h.01M18 8h.01M20 18h.01', ORANGE]],
  Area: [['b', 'M4 18 7 5l11 3 2 10z', '#FAC775'], ['c', 'M4 18 7 5l11 3 2 10z', ORANGE]],
  Camera: [['b', 'M3 8a2 2 0 0 1 2-2h2.5l1.5-2h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', GRAY], ['w', 'M12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z']],
  Layers: [['b', 'M12 3 2 8l10 5 10-5z', BLUE], ['c', 'M2 12.5l10 5 10-5M2 17l10 5 10-5', BLUE]],
  Scan: [['c', 'M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3', VIOLET], ['c', 'M7 12h10', VIOLET]],
  Organize: [['b', 'M3 3h7v8H3zM14 3h7v8h-7zM3 14h7v7H3z', BLUE], ['c', 'M14 17.5h7M17.5 14v7', GREEN]],
  Booklet: [['b', 'M12 5c-2-1.5-5-2-9-2v15c4 0 7 .5 9 2 2-1.5 5-2 9-2V3c-4 0-7 .5-9 2z', '#B5D4F4'], ['c', 'M12 5v15', BLUE]],
  Nup: [['p', PAGE, GRAY], ['b', 'M7 6h4v5H7zM13 6h4v5h-4zM7 13h4v5H7zM13 13h4v5h-4z', BLUE]],
  Back: [['n', 'M15 18l-6-6 6-6']],
  Forward: [['n', 'M9 18l6-6-6-6']],
  Sepia: [['b', 'M12 3a9 9 0 1 0 0 18z', AMBER], ['c', 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z', AMBER]],
  Font: [['c', 'M4 20 10 4h1l6 16M6.5 14h8', BLUE], ['c', 'M17 9h4', GREEN]],
  Wand: [['c', 'M4 20 15 9M14 4v3M19 9h3M17 6l2-2M10 4l1 2M20 14l-2-1', VIOLET]],

};

export const ICON_STYLES = [
  ['brand', 'Η · Μονόχρωμα στο χρώμα του Papyros (προεπιλογή)'], ['squircle', '10 · Στρογγυλεμένο τετράγωνο'], ['color', 'Πολύχρωμα'], ['thin', '1 · Λεπτή γραμμή'], ['bold', '2 · Έντονη γραμμή'], ['pastel', '3 · Γραμμή με παστέλ γέμισμα'],
  ['solid', '4 · Συμπαγή μονόχρωμα'], ['circle', '5 · Σε χρωματιστό κύκλο'], ['tile', '6 · Σε απαλό πλακίδιο'],
  ['shadow', '7 · Γραμμή με χρωματιστή σκιά'], ['half', '8 · Μισό γέμισμα'],
  ['ring', '9 · Χρωματιστό δαχτυλίδι'], ['gradient', '11 · Κύκλος με διαβάθμιση'],
  ['softcircle', '12 · Απαλός κύκλος'], ['hexagon', '13 · Εξάγωνο'], ['depth', '14 · Κύκλος με βάθος'],
  ['graphite', '15 · Σκούρος κύκλος'], ['glass', '16 · Γυαλιστερός κύκλος'],
  ['sqgrad', 'Α · Τετράγωνο με διαβάθμιση'], ['sqglass', 'Β · Γυαλιστερό τετράγωνο'], ['sqsoft', 'Γ · Απαλό τετράγωνο με σκιά'],
  ['sqoutline', 'Δ · Τετράγωνο με περίγραμμα'], ['sqdark', 'Ε · Σκούρο τετράγωνο'], ['fluent', 'ΣΤ · Ανάγλυφα χρωματιστά'],
  ['accent', 'Ζ · Γραμμή με χρωματιστή λεπτομέρεια'],
];
let style = 'squircle';
export function setIconStyle(s) { style = ICON_STYLES.some(x => x[0] === s) ? s : 'squircle'; }
export function iconStyle() { return style; }

const NEUTRAL = new Set(['#fff', 'var(--text)', undefined]);
function hueOf(parts) {
  for (const [, , c] of parts) if (!NEUTRAL.has(c)) return c;
  return '#5F5E5A';
}
function mix(hex, t) { // ανάμειξη με λευκό
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => Math.round(v + (255 - v) * t));
  return '#' + ch.map(v => v.toString(16).padStart(2, '0')).join('');
}
const L = 'stroke-linecap:round;stroke-linejoin:round';
function darken(hex, t) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => Math.round(v * (1 - t)));
  return '#' + ch.map(v => v.toString(16).padStart(2, '0')).join('');
}
// το σύμβολο μέσα σε σχήμα: σμίκρυνση γύρω από το κέντρο
function glyph(parts, color, w, k) {
  const o = 12 - 12 * k;
  return `<g transform="translate(${o} ${o}) scale(${k})"><path d="${parts.map(p => p[1]).join(' ')}" style="fill:none;stroke:${color};stroke-width:${w};stroke-linecap:round;stroke-linejoin:round"/></g>`;
}
const allPaths = parts => parts.map(p => p[1]).join(' ');

function renderColor(parts) {
  let s = '';
  for (const [role, d, color] of parts) {
    if (role === 'b') s += `<path d="${d}" style="fill:${color}"/>`;
    else if (role === 'p') s += `<path d="${d}" style="fill:#fff;stroke:${color};stroke-width:1.8;${L}"/>`;
    else if (role === 'w') s += `<path d="${d}" style="fill:none;stroke:#fff;stroke-width:1.8;${L}"/>`;
    else if (role === 'c') s += `<path d="${d}" style="fill:none;stroke:${color};stroke-width:2;${L}"/>`;
    else if (role === 'n') s += `<path d="${d}" style="fill:none;stroke:currentColor;stroke-width:1.8;${L}"/>`;
  }
  return s;
}

export function ico(name, size = 21) {
  const parts = I[name];
  if (!parts) return '';
  const hue = hueOf(parts);
  const neutralOnly = parts.every(p => p[0] === 'n');
  let s = '';
  const outline = w => `<path d="${allPaths(parts)}" style="fill:none;stroke:currentColor;stroke-width:${w};${L}"/>`;
  const bodies = parts.filter(p => p[0] === 'b' || p[0] === 'p');
  switch (neutralOnly ? 'color' : style) {
    case 'thin': s = outline(1.3); break;
    case 'bold': s = outline(2.4); break;
    case 'pastel':
      s = bodies.map(p => `<path d="${p[1]}" style="fill:${mix(hue, 0.8)};stroke:${hue};stroke-width:1.6;${L}"/>`).join('') +
        parts.filter(p => !(p[0] === 'b' || p[0] === 'p')).map(p => `<path d="${p[1]}" style="fill:none;stroke:${hue};stroke-width:1.6;${L}"/>`).join('');
      break;
    case 'solid':
      s = bodies.map(p => `<path d="${p[1]}" style="fill:currentColor;stroke:currentColor;stroke-width:1.2;${L}"/>`).join('') +
        parts.filter(p => !(p[0] === 'b' || p[0] === 'p')).map(p => `<path d="${p[1]}" style="fill:none;stroke:${p[0] === 'w' ? 'var(--panel)' : 'currentColor'};stroke-width:1.8;${L}"/>`).join('');
      break;
    case 'circle':
      s = `<circle cx="12" cy="12" r="12" style="fill:${hue}"/><g transform="translate(5 5) scale(.58)"><path d="${allPaths(parts)}" style="fill:none;stroke:#fff;stroke-width:2.6;${L}"/></g>`;
      break;
    case 'tile':
      s = `<rect width="24" height="24" rx="6" style="fill:${mix(hue, 0.82)}"/><g transform="translate(4.5 4.5) scale(.625)"><path d="${allPaths(parts)}" style="fill:none;stroke:${hue};stroke-width:2.4;${L}"/></g>`;
      break;
    case 'shadow':
      s = bodies.map(p => `<path d="${p[1]}" transform="translate(1.6 1.6)" style="fill:${mix(hue, 0.45)}"/>`).join('') + outline(1.7);
      break;
    case 'half':
      s = `<defs><clipPath id="hc-${name}"><rect x="0" y="12" width="24" height="12"/></clipPath></defs>` +
        bodies.map(p => `<path d="${p[1]}" clip-path="url(#hc-${name})" style="fill:${hue}"/>`).join('') + outline(1.7);
      break;
    case 'ring':
      s = `<circle cx="12" cy="12" r="11" style="fill:none;stroke:${hue};stroke-width:1.6"/>` + glyph(parts, hue, 2.4, 0.56);
      break;
    case 'squircle':
      s = `<rect x="0.5" y="0.5" width="23" height="23" rx="7.5" style="fill:${hue}"/>` + glyph(parts, '#fff', 2.6, 0.6);
      break;
    case 'gradient': {
      const id = `g-${name}`;
      s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mix(hue, 0.35)}"/><stop offset="1" stop-color="${darken(hue, 0.25)}"/></linearGradient></defs>` +
        `<circle cx="12" cy="12" r="12" fill="url(#${id})"/>` + glyph(parts, '#fff', 2.6, 0.58);
      break;
    }
    case 'softcircle':
      s = `<circle cx="12" cy="12" r="12" style="fill:${mix(hue, 0.8)}"/>` + glyph(parts, darken(hue, 0.15), 2.5, 0.58);
      break;
    case 'hexagon':
      s = `<path d="M12 .8l9.7 5.6v11.2L12 23.2 2.3 17.6V6.4z" style="fill:${hue};stroke:${hue};stroke-width:1.2;stroke-linejoin:round"/>` + glyph(parts, '#fff', 2.6, 0.54);
      break;
    case 'depth':
      s = `<circle cx="12.8" cy="13" r="11" style="fill:${darken(hue, 0.35)}"/><circle cx="11.6" cy="11.4" r="11" style="fill:${hue}"/>` +
        `<g transform="translate(-.6 -.8)">${glyph(parts, '#fff', 2.6, 0.56)}</g>`;
      break;
    case 'graphite':
      s = `<circle cx="12" cy="12" r="12" style="fill:#2f3640"/>` + glyph(parts, '#fff', 2.5, 0.58) + `<circle cx="19.5" cy="4.5" r="2.6" style="fill:${hue};stroke:#2f3640;stroke-width:1"/>`;
      break;
    case 'glass': {
      const id = `gl-${name}`;
      s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(hue, 0.25)}"/><stop offset="1" stop-color="${darken(hue, 0.2)}"/></linearGradient></defs>` +
        `<circle cx="12" cy="12" r="12" fill="url(#${id})"/>` + glyph(parts, '#fff', 2.6, 0.58) +
        `<ellipse cx="12" cy="6.2" rx="8.2" ry="4.4" style="fill:#fff;fill-opacity:.28"/>`;
      break;
    }
    case 'sqgrad': {
      const id = `sg-${name}`;
      s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mix(hue, 0.3)}"/><stop offset="1" stop-color="${darken(hue, 0.28)}"/></linearGradient></defs>` +
        `<rect x="0.5" y="0.5" width="23" height="23" rx="7.5" fill="url(#${id})"/>` + glyph(parts, '#fff', 2.6, 0.6);
      break;
    }
    case 'sqoutline':
      s = `<rect x="1.2" y="1.2" width="21.6" height="21.6" rx="7" style="fill:${mix(hue, 0.9)};stroke:${hue};stroke-width:1.5"/>` + glyph(parts, darken(hue, 0.1), 2.5, 0.58);
      break;
    case 'sqdark':
      s = `<rect x="0.5" y="0.5" width="23" height="23" rx="7.5" style="fill:#263238"/>` + glyph(parts, mix(hue, 0.15), 2.6, 0.6);
      break;
    case 'fluent': {
      const id = `fl-${name}`;
      s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(hue, 0.35)}"/><stop offset="1" stop-color="${darken(hue, 0.2)}"/></linearGradient></defs>`;
      for (const [role, d] of parts) {
        if (role === 'b' || role === 'p') s += `<path d="${d}" style="fill:url(#${id});stroke:${darken(hue, 0.3)};stroke-width:.6;${L}"/>`;
        else if (role === 'w') s += `<path d="${d}" style="fill:none;stroke:#fff;stroke-width:1.8;${L}"/>`;
        else s += `<path d="${d}" style="fill:none;stroke:url(#${id});stroke-width:2.4;${L}"/>`;
      }
      break;
    }
    case 'accent':
      for (const [role, d] of parts) {
        if (role === 'c' || role === 'w') s += `<path d="${d}" style="fill:none;stroke:${role === 'c' ? hue : hue};stroke-width:2;${L}"/>`;
        else s += `<path d="${d}" style="fill:none;stroke:currentColor;stroke-width:1.7;${L}"/>`;
      }
      if (!parts.some(p => p[0] === 'c' || p[0] === 'w')) s += `<circle cx="19.5" cy="19.5" r="2.6" style="fill:${hue}"/>`;
      break;
    case 'brand':
      s = outline(1.8).replace('stroke:currentColor', 'stroke:var(--accent,#0f766e)');
      break;
    case 'sqsoft':
      s = `<rect x="1.5" y="2.6" width="21" height="21" rx="7" style="fill:${darken(hue, 0.2)};opacity:.35"/>` +
        `<rect x="1" y="0.8" width="22" height="21.6" rx="7" style="fill:${mix(hue, 0.78)};stroke:${mix(hue, 0.5)};stroke-width:.8"/>` + glyph(parts, darken(hue, 0.18), 2.7, 0.58);
      break;
    case 'sqglass': {
      const id = `sq-${name}`;
      s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(hue, 0.2)}"/><stop offset="1" stop-color="${darken(hue, 0.22)}"/></linearGradient></defs>` +
        `<rect x="0.5" y="0.5" width="23" height="23" rx="7.5" fill="url(#${id})"/>` + glyph(parts, '#fff', 2.6, 0.6) +
        `<path d="M3 8.5C3 4.9 5.4 2.5 9 2.5h6c3.6 0 6 2.4 6 6v.5C15 6.6 9 6.6 3 9z" style="fill:#fff;fill-opacity:.3"/>`;
      break;
    }
    default: s = renderColor(parts);
  }
  return `<svg class="pi" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${s}</svg>`;
}
