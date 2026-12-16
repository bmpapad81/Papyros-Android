// Γλώσσα διεπαφής: τα κείμενα γράφονται στα ελληνικά και μεταφράζονται στα αγγλικά όταν χρειάζεται.
const EN = {
  'Σχέδιο': 'Draw', 'Υπογράμμιση': 'Underline', 'Διαγράμμιση': 'Strikethrough',
  'Επεξεργασία PDF': 'Edit PDF',
  'Χέρι': 'Hand',
  'Επιλογή': 'Select',
  'Τέλος': 'Done',
  'Λίστα σχολίων': 'Comments list',
  'Αλλαγή κειμένου': 'Edit text',
  'Αλλαγή εικόνων': 'Edit images',
  'Νέο κείμενο': 'Add text',
  'Νέα εικόνα': 'Add image',
  'Σβήσιμο': 'Erase',
  'Μαύρισμα': 'Redact',
  'Κενό': 'Gap',
  'Αλλαγή σελίδας': 'Page break',
  'Σύνδεσμος': 'Link',
  'Οργάνωση': 'Organize',
  'Οργάνωση σελίδων': 'Organize pages',
  'Οργάνωση σελίδων…': 'Organize pages…',
  'ΣΕΛΙΔΕΣ': 'PAGES',
  'Αριστερά': 'Left',
  'Δεξιά': 'Right',
  'Αποκοπή': 'Cut',
  'Αντιγραφή': 'Copy',
  'Επικόλληση': 'Paste',
  'Κενή': 'Blank',
  'Από αρχείο': 'From file',
  'Αναζήτηση εργαλείου…': 'Search tools…',
  'Δεν βρέθηκε εργαλείο': 'No tool found',
  'Επεξεργασία & οργάνωση': 'Edit & organize',
  'Μετατροπή': 'Convert',
  'Φόρμες & υπογραφές': 'Forms & signatures',
  'Ασφάλεια': 'Security',
  'Σχόλια & έλεγχος': 'Comments & review',
  'Προβολή & ανάγνωση': 'View & read',
  'Συνένωση αρχείων…': 'Combine files…',
  'Σάρωση από φωτογραφίες': 'Scan from photos',
  'Σάρωση από φωτογραφίες…': 'Scan from photos…',
  'Πολλές σελίδες ανά φύλλο': 'Pages per sheet',
  'Πολλές σελίδες ανά φύλλο…': 'Pages per sheet…',
  'Φυλλάδιο': 'Booklet',
  'Φυλλάδιο…': 'Booklet…',
  'Αυτόματος εντοπισμός πεδίων': 'Detect form fields',
  'Σύνοψη σχολίων': 'Comment summary',
  'Σύνοψη σχολίων…': 'Comment summary…',
  'Επίπεδα': 'Layers',
  'Επίπεδα…': 'Layers…',
  'Χρώματα ανάγνωσης': 'Reading colors',
  'Χρώματα ανάγνωσης…': 'Reading colors…',
  'Πλέγμα': 'Grid',
  'Περιστροφή προβολής': 'Rotate view',
  'Στιγμιότυπο': 'Snapshot',
  'Μεγεθυντικός φακός': 'Loupe',
  'Μέτρηση περιμέτρου': 'Measure perimeter',
  'Μέτρηση εμβαδού': 'Measure area',
  'Αφαίρεση κωδικού': 'Remove password',
  'Σύνδεσμοι από διευθύνσεις': 'Links from addresses',
  'Πρόσφατα αρχεία…': 'Recent files…',
  'Κλείσιμο των άλλων καρτελών': 'Close other tabs',
  'Μία σελίδα κάθε φορά': 'Single page',
  'Δύο σελίδες (με εξώφυλλο)': 'Two pages (cover)',
  'Δύο σελίδες (χωρίς εξώφυλλο)': 'Two pages (no cover)',
  'Περικοπή σελίδων…': 'Crop pages…',
  'Περικοπή με το ποντίκι': 'Crop with mouse',
  'Κενό ανάμεσα σε γραμμές': 'Gap between lines',
  'Επιλογή όλων στη σελίδα': 'Select all on page',
  'Βρες και μαύρισε…': 'Find & redact…',
  'Αφαίρεση κρυφών στοιχείων': 'Remove hidden info',
  'Πρόσφατες': 'Recent',
  'Των Windows': 'Windows fonts',
  'Του Papyros (πάντα διαθέσιμες)': 'Papyros (always available)',
  'Αναζήτηση γραμματοσειράς…': 'Search fonts…',
  'χωρίς ελληνικά': 'no Greek',
  'Φόρτωση γραμματοσειρών…': 'Loading fonts…',
  'Όπως το PDF': 'Like the PDF',
  'Συνεχές κείμενο': 'Flowing text',
  'Εμφάνιση': 'Look',
  'Προεπισκόπηση': 'Preview',
  'Αυτόματες γωνίες': 'Auto corners',
  'Όλη η εικόνα': 'Whole image',
  'Καθάρισμα σαν σάρωση': 'Clean like a scan',
  'Αρχικά χρώματα': 'Original colors',
  'Γκρι': 'Gray',
  'Ασπρόμαυρο (κείμενο)': 'Black & white (text)',
  'Όπως η φωτογραφία': 'Same as photo',
  'Προσθήκη στο έγγραφο': 'Add to document',
  'Δημιουργία PDF': 'Create PDF',
  'Εφαρμογή σε': 'Apply to',
  'Όλες τις σελίδες': 'All pages',
  'Μονές σελίδες': 'Odd pages',
  'Ζυγές σελίδες': 'Even pages',
  'Σελίδες…': 'Pages…',
  'Άκυρο': 'Cancel', 'Άλλο χρώμα': 'More colors', 'Άνοιγμα': 'Open', 'Άνοιγμα (Ctrl+O)': 'Open (Ctrl+O)', 'Άνοιγμα PDF': 'Open PDF', 'Άνοιγμα…': 'Open…',
  'Άφησε τα αρχεία εδώ': 'Drop files here', 'Έκδοση PDF': 'PDF version', 'Έλλειψη': 'Ellipse', 'Έντονα': 'Bold', 'Έξοδος': 'Exit',
  'Όλα τα εργαλεία': 'All tools', 'Όλα τα εργαλεία…': 'All tools…', 'Όλες': 'All', 'Όλες οι σελίδες': 'All pages', 'Όπως το σύστημα': 'Same as system', 'Όχι': 'No', 'Ναι': 'Yes',
  'Ακύρωση / Επιλογή': 'Cancel / Select', 'Αλλαγή σελίδων': 'Assemble pages', 'Αλλαγή σφραγίδας': 'Change stamp', 'Ανά': 'Every',
  'Ανάγνωση φωναχτά': 'Read aloud', 'Ανάλυση': 'Resolution', 'Αναίρεση': 'Undo', 'Αναίρεση (Ctrl+Z)': 'Undo (Ctrl+Z)', 'Αναίρεση / Επανάληψη': 'Undo / Redo',
  'Αναζήτηση': 'Search', 'Αναζήτηση (Ctrl+F)': 'Find (Ctrl+F)', 'Αναζήτηση στο έγγραφο…': 'Search the document…', 'Αναζήτηση…': 'Find…',
  'Αντιγράφηκε': 'Copied', 'Αντιγραφή / Επικόλληση στοιχείου': 'Copy / paste item', 'Αντιγραφή κειμένου': 'Copy text', 'Αντιγραφή στοιχείου': 'Copy item',
  'Αντικατάσταση…': 'Replace…', 'Αποθήκευση': 'Save', 'Αποθήκευση (Ctrl+S)': 'Save (Ctrl+S)', 'Αποθήκευση αλλαγών;': 'Save changes?',
  'Αποθήκευση για επόμενη φορά': 'Keep for next time', 'Αποθήκευση ως': 'Save as', 'Αποθήκευση ως…': 'Save as…', 'Αποθήκευση…': 'Saving…',
  'Αποθηκευμένες': 'Saved', 'Αποτέλεσμα συμπίεσης': 'Compression result', 'Απόκρυψη': 'Redact', 'Απόκρυψη (μόνιμη διαγραφή περιεχομένου)': 'Redact (permanently remove content)',
  'Απόκρυψη περιεχομένου': 'Redact content', 'Αρίθμηση Bates': 'Bates numbering', 'Αρίθμηση Bates…': 'Bates numbering…', 'Αριθμοί σελίδων': 'Page numbers', 'Αριθμοί σελίδων…': 'Page numbers…',
  'Αρχεία': 'Files', 'Αρχείο': 'File', 'Αρχείο με κωδικό': 'Password-protected file', 'Αρχική προβολή': 'Initial view', 'Αυτή η σελίδα': 'This page', 'Αυτός ο πίνακας': 'This sheet',
  'Αφαίρεση': 'Remove', 'Αφαίρεση μεταδεδομένων, συνημμένων και σεναρίων κατά την αποθήκευση': 'Remove metadata, attachments and scripts when saving', 'Αφαίρεση περικοπής': 'Remove crop',
  'Βέλος': 'Arrow', 'Βοήθεια': 'Help', 'Γέμισμα': 'Fill', 'Γραμμή (Shift: ευθεία)': 'Line (Shift: straight)', 'Γραμματοσειρά': 'Font', 'Γωνία': 'Angle',
  'Δεν βρέθηκε': 'Not found', 'Δεν γίνεται να διαγραφούν όλες οι σελίδες': 'You can’t delete every page', 'Δεν δόθηκαν έγκυρα εύρη σελίδων': 'No valid page ranges',
  'Δεν υπάρχει περικοπή': 'No crop to remove', 'Δημιούργησε ή διάλεξε πρώτα μια υπογραφή': 'Create or pick a signature first',
  'Διάβασε, σχολίασε, υπόγραψε και επεξεργάσου PDF — όλα τοπικά στον υπολογιστή σου.': 'Read, annotate, sign and edit PDFs — all locally on your computer.',
  'Διάλεξε ή γράψε κείμενο σφραγίδας': 'Pick or type stamp text', 'Διάλεξε εικόνα υπογραφής (PNG με διάφανο φόντο ή JPG). Το λευκό φόντο αφαιρείται αυτόματα.': 'Choose a signature image (PNG with transparency or JPG). White background is removed automatically.',
  'Διάλεξε επίπεδο συμπίεσης. Το αρχικό αρχείο δεν αλλάζει· το αποτέλεσμα αποθηκεύεται ως νέο αρχείο.': 'Choose a compression level. The original file is not changed; the result is saved as a new file.',
  'Διαγραφή': 'Delete', 'Διαγραφή αποθηκευμένων υπογραφών': 'Delete saved signatures', 'Διαγραφή σελίδων': 'Delete pages', 'Διαγραφή στοιχείου ή σελίδων': 'Delete item or pages',
  'Διαφάνεια': 'Opacity', 'Διαχωρισμός': 'Split', 'Διαχωρισμός PDF': 'Split PDF', 'Διαχωρισμός PDF…': 'Split PDF…', 'Διαχωρισμός…': 'Splitting…', 'Δικό σου κείμενο': 'Custom text',
  'Διπλότυπο': 'Duplicate', 'Διπλότυπο σελίδας': 'Duplicate page', 'Εικόνα': 'Image', 'Εικόνες': 'Images', 'Εικόνες σε PDF': 'Images to PDF', 'Εικόνες σε PDF…': 'Images to PDF…',
  'Εισαγωγή / συνένωση αρχείων…': 'Insert / combine files…', 'Εισαγωγή PDF/εικόνων μετά την τρέχουσα': 'Insert PDF/images after current page', 'Εισαγωγή αρχείου μετά…': 'Insert file after…', 'Εισαγωγή…': 'Inserting…',
  'Εκτύπωση': 'Print', 'Εκτύπωση (Ctrl+P)': 'Print (Ctrl+P)', 'Εκτύπωση…': 'Print…', 'Ελαφριά – χωρίς απώλειες': 'Light – lossless', 'Ελεύθερο σχέδιο': 'Freehand',
  'Εμφάνιση πλαϊνής στήλης κατά την εκκίνηση': 'Show sidebar on start', 'Εμφάνιση/απόκρυψη στήλης': 'Show/hide sidebar', 'Εξαγωγή': 'Export', 'Εξαγωγή επιλεγμένων σε νέο PDF': 'Extract selected to new PDF',
  'Εξαγωγή επιλεγμένων σελίδων…': 'Extract selected pages…', 'Εξαγωγή κειμένου (.txt)…': 'Export text (.txt)…', 'Εξαγωγή σε Word (.docx)…': 'Export to Word (.docx)…', 'Εξαγωγή σε εικόνες…': 'Export to images…',
  'Εξαγωγή σε νέο PDF…': 'Extract to new PDF…', 'Εξαγωγή σελίδων': 'Extract pages', 'Εξαγωγή σελίδων ως εικόνες': 'Export pages as images', 'Εξαγωγή…': 'Exporting…',
  'Επίθεμα': 'Suffix', 'Επανάληψη': 'Redo', 'Επανάληψη (Ctrl+Y)': 'Redo (Ctrl+Y)', 'Επεξεργασία': 'Edit', 'Επεξεργασία εικόνων': 'Edit images', 'Επεξεργασία εικόνων του PDF': 'Edit PDF images',
  'Επεξεργασία κειμένου': 'Edit text', 'Επεξεργασία υπάρχοντος κειμένου': 'Edit existing text', 'Επιβεβαίωση': 'Confirm', 'Επικόλληση στοιχείου': 'Paste item',
  'Επιλογή & μετακίνηση': 'Select & move', 'Επιλογή / αντιγραφή κειμένου': 'Select / copy text', 'Επισήμανση': 'Highlight', 'Επιτρέπεται': 'Allowed', 'Επόμενο': 'Next', 'Προηγούμενο': 'Previous',
  'Εργαλεία': 'Tools', 'Εφαρμογή': 'Apply', 'Η ανάγνωση σταμάτησε': 'Reading stopped', 'Η προστασία θα εφαρμοστεί στην αποθήκευση': 'Protection will be applied when saving',
  'Θέμα': 'Theme', 'Θέση': 'Position', 'Ιδιότητες': 'Properties', 'Ιδιότητες εγγράφου': 'Document properties', 'Ιδιότητες εγγράφου…': 'Document properties…',
  'Ισχυρή – μικρότερο αρχείο': 'Strong – smaller file', 'Κάθε σελίδα σε ξεχωριστό αρχείο': 'Each page to its own file',
  'Κάνε κλικ στη σελίδα για να τοποθετήσεις τη σφραγίδα': 'Click on the page to place the stamp', 'Κάνε κλικ στη σελίδα για να τοποθετήσεις την εικόνα': 'Click on the page to place the image',
  'Κάνε κλικ στη σελίδα για να τοποθετήσεις την υπογραφή': 'Click on the page to place the signature',
  'Κάνε κλικ σε μια εικόνα του PDF για να τη μετακινήσεις, να αλλάξεις το μέγεθος, να την αντικαταστήσεις ή να τη διαγράψεις.': 'Click an image in the PDF to move, resize, replace or delete it.',
  'Κάνε κλικ σε ένα στοιχείο για να το επιλέξεις. Διπλό κλικ σε κείμενο για επεξεργασία.': 'Click an item to select it. Double-click text to edit.',
  'Κάνε κλικ σε μια γραμμή κειμένου του PDF για να την αλλάξεις.': 'Click a line of text in the PDF to change it.',
  'Κάτω αριστερά': 'Bottom left', 'Κάτω δεξιά': 'Bottom right', 'Κάτω κέντρο': 'Bottom center', 'Πάνω αριστερά': 'Top left', 'Πάνω δεξιά': 'Top right', 'Πάνω κέντρο': 'Top center',
  'Καθαρισμός': 'Sanitize', 'Καθαρισμός μεταδεδομένων': 'Remove metadata', 'Καθαρισμός πρόσφατων': 'Clear recent files', 'Κατάληξη συμπιεσμένου αρχείου': 'Compressed file suffix',
  'Κείμενο': 'Text', 'Κενή σελίδα': 'Blank page', 'Κενή σελίδα μετά': 'Blank page after', 'Κενή σελίδα μετά την τρέχουσα': 'Blank page after current',
  'Κεφαλίδα / υποσέλιδο': 'Header / footer', 'Κεφαλίδα αριστερά': 'Header left', 'Κεφαλίδα δεξιά': 'Header right', 'Κεφαλίδα κέντρο': 'Header center',
  'Κεφαλίδα και υποσέλιδο': 'Header and footer', 'Κεφαλίδα και υποσέλιδο…': 'Header and footer…', 'Υποσέλιδο αριστερά': 'Footer left', 'Υποσέλιδο δεξιά': 'Footer right', 'Υποσέλιδο κέντρο': 'Footer center',
  'Κλείσιμο': 'Close', 'Κλείσιμο εγγράφου': 'Close document', 'Κρυπτογράφηση': 'Encryption',
  'Κρυπτογράφηση AES‑256. Ο κωδικός ανοίγματος χρειάζεται για να διαβαστεί το αρχείο· ο κωδικός κατόχου ελέγχει τα δικαιώματα.': 'AES‑256 encryption. The open password is needed to read the file; the owner password controls permissions.',
  'Κωδικός': 'Password', 'Κωδικός / κρυπτογράφηση': 'Password / encryption', 'Κωδικός ανοίγματος': 'Open password', 'Κωδικός κατόχου': 'Owner password', 'Κόκκινο': 'Red', 'Μαύρο': 'Black', 'Μπλε': 'Blue',
  'Λέξεις-κλειδιά': 'Keywords', 'Λευκό κάλυμμα (σβήσιμο)': 'Whiteout (erase)', 'Μέγεθος': 'Size', 'Μέγεθος σελίδας': 'Page size',
  'Μέγιστη – σελίδες ως εικόνες (χάνεται το επιλέξιμο κείμενο)': 'Maximum – pages as images (text no longer selectable)', 'Μέτρια – εικόνες καλής ποιότητας': 'Medium – good image quality',
  'Με εύρη:': 'By ranges:', 'Με πατούρες': 'Serif', 'Χωρίς πατούρες': 'Sans-serif', 'Σταθερού πλάτους': 'Monospace',
  'Μείωση μεγέθους (συμπίεση)…': 'Reduce file size…', 'Μείωση μεγέθους αρχείου': 'Reduce file size', 'Μεγέθυνση': 'Zoom in', 'Μεγέθυνση (Ctrl +)': 'Zoom in (Ctrl +)',
  'Μεγέθυνση / Σμίκρυνση': 'Zoom in / out', 'Σμίκρυνση': 'Zoom out', 'Σμίκρυνση (Ctrl −)': 'Zoom out (Ctrl −)', 'Μετά:': 'After:', 'Πριν:': 'Before:',
  'Μετακίνηση κάτω': 'Move down', 'Μετακίνηση πάνω': 'Move up', 'Μορφή': 'Format', 'Μπάρα μενού': 'Menu bar',
  'Μπορείς να γράψεις {n} για αριθμό σελίδας, {N} για σύνολο, {date} για ημερομηνία, {file} για όνομα αρχείου.': 'Use {n} for page number, {N} for total, {date} for date, {file} for file name.',
  'Μπροστά': 'Bring forward', 'Πίσω': 'Send back', 'Εικόνα σε DXF (σχέδιο CAD)…': 'Image to DXF (CAD drawing)…', 'PDF σε DXF…': 'PDF to DXF…', 'DXF σε PDF (άνοιγμα σχεδίου)…': 'DXF to PDF (open drawing)…', 'Εικόνα σε DXF': 'Image to DXF', 'PDF σε DXF': 'PDF to DXF', 'DXF σε PDF': 'DXF to PDF', 'Σχέδιο CAD από φωτογραφία ή σάρωση': 'CAD drawing from a photo or scan', 'Γραμμές από PDF του AutoCAD': 'Lines from AutoCAD PDFs', 'Άνοιγμα σχεδίων CAD': 'Open CAD drawings', 'Άνοιγμα DXF': 'Open DXF', 'Σχέδια CAD': 'CAD drawings',
  'Νέο κενό PDF': 'New blank PDF', 'Νέο παράθυρο': 'New window',
  'Να περικοπούν μόνο η τρέχουσα ή όλες οι σελίδες στο ίδιο πλαίσιο;': 'Crop only this page or all pages to the same box?', 'Νυχτερινή ανάγνωση': 'Night reading',
  'Οι ιδιότητες θα γραφτούν στην αποθήκευση': 'Properties will be written when saving', 'Οι κωδικοί δεν ταιριάζουν': 'Passwords don’t match', 'Οι ρυθμίσεις αποθηκεύτηκαν': 'Settings saved',
  'Οι τιμές γράφονται στο αρχείο κατά την αποθήκευση.': 'Values are written to the file when you save.', 'Οι υπογραφές διαγράφηκαν': 'Signatures deleted',
  'Ολόκληρη σελίδα': 'Fit page', 'Ονοματεπώνυμο': 'Full name', 'Ορθογώνιο': 'Rectangle', 'Πάχος': 'Width', 'Παραγωγός': 'Producer', 'Παρουσίαση': 'Presentation',
  'Περικοπή': 'Crop', 'Περικοπή σελίδας': 'Crop page', 'Περικοπή σελίδων': 'Crop pages', 'Περιστροφή': 'Rotate', 'Περιστροφή αριστερά': 'Rotate left', 'Περιστροφή δεξιά': 'Rotate right', 'Περιστροφή σελίδων': 'Rotate pages',
  'Πλάγια': 'Italic', 'Πλήρης οθόνη': 'Full screen', 'Πλαϊνή στήλη': 'Sidebar', 'Πληκτρολόγηση': 'Type', 'Πραγματικό μέγεθος': 'Actual size',
  'Πραγματικό μέγεθος / Ολόκληρη σελίδα / Πλάτος': 'Actual size / Fit page / Fit width', 'Προβολή': 'View', 'Προβολή βιβλίου (2 σελίδες)': 'Book view (2 pages)', 'Συνεχής κύλιση': 'Continuous scroll',
  'Προετοιμασία εκτύπωσης…': 'Preparing to print…', 'Προσαρμογή στο πλάτος': 'Fit width', 'Προσαρμογή στο πλάτος (Ctrl+0)': 'Fit width', 'Προσθήκη ημερομηνίας': 'Add date',
  'Προσθήκη κειμένου': 'Add text', 'Προσθήκη στο τέλος': 'Append', 'Προστασία εγγράφου': 'Protect document', 'Προστασία με κωδικό…': 'Protect with password…', 'Προσωρινό χέρι': 'Temporary hand',
  'Πρόγραμμα ανάγνωσης και επεξεργασίας PDF. Λειτουργεί εντελώς τοπικά — τα αρχεία σου δεν φεύγουν από τον υπολογιστή.': 'PDF reader and editor. Works fully offline — your files never leave your computer.',
  'Πρόθεμα': 'Prefix', 'Πρώτος αριθμός': 'First number', 'Ρυθμίσεις': 'Settings', 'Ρυθμίσεις…': 'Settings…', 'Σελίδα': 'Page', 'Σελίδες': 'Pages', 'Σελιδοδείκτες': 'Bookmarks',
  'Σημείωμα': 'Sticky note', 'Σκοτεινό': 'Dark', 'Φωτεινό': 'Light', 'Φωτεινό / σκοτεινό θέμα': 'Light / dark theme', 'Συγγραφέας': 'Author', 'Τίτλος': 'Title', 'Θέμα ': 'Subject',
  'Συμπίεση': 'Compress', 'Συμπίεση…': 'Compressing…', 'Συμπλήρωση φορμών': 'Fill forms', 'Συνένωση PDF': 'Combine PDFs', 'Συνένωση αρχείων': 'Combine files', 'Συνένωση: προσθήκη PDF/εικόνων…': 'Combine: add PDFs/images…',
  'Συντομεύσεις': 'Shortcuts', 'Συντομεύσεις πληκτρολογίου': 'Keyboard shortcuts', 'Σφραγίδα': 'Stamp', 'Σχεδίαση': 'Draw', 'Σχετικά': 'About',
  'Ορισμός ως προεπιλογή για PDF…': 'Set as default PDF app…', 'Ορισμός ως προεπιλογή': 'Set as default', 'Καλώς ήρθες': 'Welcome', 'Ξεκίνα': 'Get started', 'Το Papyros ενημερώθηκε': 'Papyros was updated', 'Τι νέο υπάρχει': 'What’s new', 'Εντάξει': 'OK', 'Άνοιγε τα PDF με διπλό κλικ στο Papyros': 'Open PDFs in Papyros with a double-click', 'Καρφίτσωσέ το στη γραμμή εργασιών': 'Pin it to the taskbar', 'Δύο γρήγορες ρυθμίσεις για πιο άνετη χρήση': 'Two quick settings for easier use',
 'Διάβασε, σχολίασε, υπόγραψε και επεξεργάσου τα PDF σου. Όλη η δουλειά γίνεται πάνω στον δικό σου υπολογιστή: τα έγγραφά σου δεν ανεβαίνουν πουθενά.': 'Read, annotate, sign and edit your PDFs. All the work happens on your own computer: your documents are never uploaded.', 'Άδεια χρήσης': 'License', 'Βιβλιοθήκες & άδειες τρίτων': 'Libraries & third-party licenses', 'Έλεγχος για ενημερώσεις': 'Check for updates', 'Σχόλια': 'Comments',
  'Σύγκριση': 'Compare', 'Σύγκριση εγγράφων': 'Compare documents', 'Σύγκριση με άλλο PDF…': 'Compare with another PDF…', 'Σύγκριση…': 'Comparing…',
  'Σύρε ένα πλαίσιο γύρω από το μέρος της σελίδας που θέλεις να κρατήσεις.': 'Drag a box around the part of the page you want to keep.',
  'Σύρε πάνω σε περιοχή για να την καλύψεις.': 'Drag over an area to cover it.',
  'Σύρε πάνω στο περιεχόμενο που θέλεις να εξαφανιστεί. Κατά την αποθήκευση αφαιρείται οριστικά (η σελίδα γίνεται εικόνα).': 'Drag over content to remove it. It is permanently removed when saving (the page becomes an image).',
  'Σύρε τη γωνία για αλλαγή μεγέθους (Shift: ελεύθερα).': 'Drag the corner to resize (Shift: free).',
  'Σύρε για να μετακινηθείς στο έγγραφο. (Κράτα πατημένο το Space για προσωρινό χέρι.)': 'Drag to move around the document. (Hold Space for a temporary hand.)',
  'Επίλεξε κείμενο με το ποντίκι και πάτα Ctrl+C για αντιγραφή.': 'Select text with the mouse and press Ctrl+C to copy.',
  'Τα μεταδεδομένα, τα συνημμένα και τα σενάρια θα αφαιρεθούν στην αποθήκευση': 'Metadata, attachments and scripts will be removed when saving',
  'Τα πρόσφατα καθαρίστηκαν': 'Recent files cleared', 'Το αρχείο Word δημιουργήθηκε': 'Word file created', 'Το αρχείο δεν βρέθηκε': 'File not found',
  'Το αρχείο έχει κωδικό. Ο ίδιος κωδικός θα διατηρηθεί στην αποθήκευση (αλλαγή από Εργαλεία → Προστασία).': 'This file has a password. It will be kept when saving (change it in Tools → Protect).',
  'Το αρχείο θα αποθηκευτεί χωρίς κωδικό': 'The file will be saved without a password', 'Το κείμενο εξήχθη': 'Text exported', 'Το συμπιεσμένο αρχείο αποθηκεύτηκε': 'Compressed file saved',
  'Τοποθέτηση': 'Place', 'Τρέχον έγγραφο:': 'Current document:', 'Τροποποίηση': 'Modify', 'Τροποποιήθηκε': 'Modified', 'Δημιουργήθηκε': 'Created',
  'Υδατογράφημα': 'Watermark', 'Υδατογράφημα…': 'Watermark…', 'Υπογραφή': 'Signature', 'Φόντο': 'Background', 'Φόρμα': 'Form', 'Φόρμες': 'Forms',
  'Χέρι (μετακίνηση προβολής)': 'Hand (pan)', 'Χρώμα': 'Color', 'Χωρίς αποθήκευση': 'Don’t save', 'Χωρίς αριθμό στην πρώτη σελίδα': 'No number on first page', 'Χωρίς κωδικό': 'No password',
  'Ψηφία': 'Digits', 'ή σύρε αρχεία εδώ': 'or drop files here', 'Αφαίρεση περικοπής ': 'Remove crop', 'Αρχείο ': 'File', 'Θέση ': 'Location', 'Σελίδες ': 'Pages',
  'Ελληνικά': 'Ελληνικά', 'Γλώσσα / Language': 'Language / Γλώσσα', 'Αποθήκευση αλλαγών': 'Save changes', 'Πρόσφατα αρχεία': 'Recent files',
  'Δεν υπάρχουν αποθηκευμένες υπογραφές.': 'No saved signatures.', 'Το έγγραφο δεν έχει σελιδοδείκτες.': 'This document has no bookmarks.',
  'Το έγγραφο δεν έχει πεδία φόρμας.': 'This document has no form fields.', 'Τα κείμενα των δύο εγγράφων είναι ίδια.': 'The two documents have the same text.',
  'Αποθηκεύτηκε': 'Saved', 'Εικόνες σε PDF ': 'Images to PDF', 'Δεν ήταν δυνατή η ανάγνωση της εικόνας': 'Couldn’t read the image',
  'Η ανάγνωση φωναχτά δεν υποστηρίζεται σε αυτόν τον υπολογιστή': 'Read aloud isn’t supported on this computer', 'Τι θέλεις να κάνεις με': 'What do you want to do with',
  'Έλεγχος για ενημερώσεις…': 'Check for updates…', 'Νέα έκδοση διαθέσιμη': 'New version available', 'Εγκατάσταση τώρα': 'Install now', 'Αργότερα': 'Later', 'Παράλειψη αυτής': 'Skip this version', 'Άνοιγμα σελίδας': 'Open page', 'Αποθετήριο GitHub': 'GitHub repository', 'Αυτόματος έλεγχος για νέα έκδοση (μία φορά την ημέρα)': 'Check for new versions automatically (once a day)', 'Στυλ εικονιδίων': 'Icon style',
  'Εμφάνιση…': 'Appearance…', 'Στυλ εικονιδίων…': 'Icon styles…', 'Όπως τα Windows': 'Same as Windows', 'Ενημερώσεις…': 'Updates…', 'Ενημερώσεις': 'Updates',
  'Έλεγχος για ενημερώσεις τώρα': 'Check for updates now', 'Όλες οι ρυθμίσεις…': 'All settings…', 'Κλασικό Papyros': 'Classic Papyros', 'Γυάλινο': 'Glass', 'Συμπαγές': 'Compact', 'Μαλακό': 'Soft',
  'Φωτεινό / σκοτεινό': 'Light / dark', 'Εικονίδια': 'Icons', 'Ταιριαστά με την εμφάνιση': 'Matching the appearance', 'Επιλεγμένο': 'Selected', 'Έλεγχος τώρα': 'Check now',
  'Να με ρωτάει (προτείνεται)': 'Ask me (recommended)', 'Αθόρυβα, στο κλείσιμο του προγράμματος': 'Silently, when the program closes', 'Μόνο όταν το ζητήσω εγώ': 'Only when I ask',
  'Ισχύει για όλες τις επόμενες ενημερώσεις.': 'Applies to all future updates.', 'Όταν βγαίνει νέα έκδοση:': 'When a new version is released:', 'Όταν βγαίνει νέα έκδοση': 'When a new version is released',
  'Να με ρωτάει': 'Ask me', 'Αθόρυβα, στο κλείσιμο': 'Silently, on close', 'Μόνο όταν το ζητήσω': 'Only when I ask', 'Τι νέο έχει': 'What’s new',
  'Κατέβηκε και ελέγχθηκε. Θα εγκατασταθεί αυτόματα όταν κλείσεις το Papyros.': 'Downloaded and verified. It will be installed automatically when you close Papyros.',
  'Φωτεινό ': 'Light', 'Πλήρης οθόνη ': 'Full screen', 'Space (κράτημα)': 'Space (hold)', 'σελ.': 'p.',
};
const RULES = [
  [/^Σελίδα (\d+) από (\d+)$/, 'Page $1 of $2'], [/^(\d+) επιλεγμένες$/, '$1 selected'], [/^Αποθηκεύτηκε \((.*)\)$/, 'Saved ($1)'],
  [/^Προστέθηκαν (\d+) σελίδες$/, 'Added $1 pages'], [/^Εξήχθησαν (\d+) εικόνες$/, 'Exported $1 images'], [/^Δημιουργήθηκαν (\d+) αρχεία$/, 'Created $1 files'],
  [/^\/ (\d+)$/, '/ $1'], [/^Επιλεγμένες \((\d+)\)$/, 'Selected ($1)'],
];

let lang = 'el';
const ATTRS = ['title', 'placeholder', 'aria-label'];

export function tr(s) {
  if (lang !== 'en' || !s) return s;
  const t = s.trim();
  if (EN[t]) return s.replace(t, EN[t]);
  for (const [re, rep] of RULES) if (re.test(t)) return s.replace(t, t.replace(re, rep));
  return s;
}

function translateNode(n) {
  if (n.nodeType === 3) {
    if (!/[Ͱ-Ͽ]/.test(n.nodeValue)) return;
    const t = tr(n.nodeValue);
    if (t !== n.nodeValue) { n.__orig = n.nodeValue; n.nodeValue = t; }
    return;
  }
  if (n.nodeType !== 1) return;
  if (n.classList?.contains('textLayer') || n.tagName === 'svg' || n.tagName === 'TEXTAREA') return;
  for (const a of ATTRS) {
    const v = n.getAttribute(a);
    if (v && /[Ͱ-Ͽ]/.test(v)) { const t = tr(v); if (t !== v) { n.setAttribute('data-orig-' + a, v); n.setAttribute(a, t); } }
  }
  for (const c of n.childNodes) translateNode(c);
}
function restoreNode(n) {
  if (n.nodeType === 3) { if (n.__orig) { n.nodeValue = n.__orig; delete n.__orig; } return; }
  if (n.nodeType !== 1) return;
  for (const a of ATTRS) { const o = n.getAttribute('data-orig-' + a); if (o) { n.setAttribute(a, o); n.removeAttribute('data-orig-' + a); } }
  for (const c of n.childNodes) restoreNode(c);
}

let observer;
export function applyLang(l) {
  lang = l === 'en' ? 'en' : 'el';
  document.documentElement.lang = lang;
  if (lang === 'en') {
    translateNode(document.body);
    if (!observer) {
      observer = new MutationObserver(muts => {
        if (lang !== 'en') return;
        for (const m of muts) {
          if (m.type === 'characterData') translateNode(m.target);
          else if (m.type === 'attributes') translateNode(m.target);
          else m.addedNodes.forEach(translateNode);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
  } else restoreNode(document.body);
}
export function currentLang() { return lang; }
