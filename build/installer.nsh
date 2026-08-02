; electron-builder NSIS customization — hooked in via build.nsis.include in package.json.
; Uninstalling only ever removes the installed program files by default (electron-builder's
; deleteAppDataOnUninstall defaults to false, and we deliberately don't force it true — a real
; customer's invoices/customers/products live in %APPDATA%\billing-desktop-app\billing.db, which
; must survive an accidental or routine uninstall/reinstall). Instead, ask once, explicitly, so
; the choice is the user's — not silently keep-forever, not silently wipe-forever.
!macro customUnInstall
  MessageBox MB_YESNO|MB_ICONQUESTION "Also permanently delete your business data (invoices, customers, products, and settings)?$\r$\n$\r$\nChoose No to keep your data — for example, if you plan to reinstall later." IDYES un.deleteAppData IDNO un.keepAppData
  un.deleteAppData:
    RMDir /r "$APPDATA\billing-desktop-app"
    Goto un.appDataDone
  un.keepAppData:
  un.appDataDone:
!macroend
