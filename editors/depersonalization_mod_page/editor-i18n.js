const locales = ["zh-CN", "en-US", "zh-TW"];

const messages = {
  title: ["mod 页面", "Mod page", "模組頁面"],
  loading: ["正在加载页面…", "Loading page…", "正在載入頁面…"],
  pendingEdits: ["文件已更新。已保留本页草稿，刷新会放弃草稿。", "The file changed. Your drafts are still here. Reloading will discard them.", "檔案已更新。已保留本頁草稿，重新載入會捨棄草稿。"],
  pendingPage: ["另一页的反馈仍在等待处理，请稍后再发送。", "Another page has pending feedback. Try again after it is applied.", "另一頁的回饋仍在等待處理，請稍後再傳送。"],
  assetPrompt: ["生成提示词", "Image prompt", "生成提示詞"],
  ownImage: ["使用自己的图片", "Use your own image", "使用自己的圖片"],
  imageSource: ["本地路径或图片链接", "Local path or image URL", "本機路徑或圖片連結"],
  pickImage: ["选择图片", "Choose image", "選擇圖片"],
  replaceAsset: ["替换图片", "Replace image", "替換圖片"],
  replaceHint: ["先预览，确认后再使用。", "Preview first. Confirm to use the image.", "先預覽，確認後再使用。"],
  generateMove: ["生成通用移动动画", "Generate movement animation", "生成通用移動動畫"],
  generateWalk: ["生成行走动画", "Generate walk animation", "生成行走動畫"],
  generateRun: ["生成奔跑动画", "Generate run animation", "生成奔跑動畫"],
  generateCombat: ["生成单帧动作", "Generate single-frame action", "生成單幀動作"],
  generateIdle: ["生成待机动画", "Generate idle animation", "生成待機動畫"],
  generateIdleFrame: ["生成起始帧", "Generate starting frame", "生成起始幀"],
  generateAsset: ["生成候选图", "Generate candidate", "產生候選圖片"],
  clearAsset: ["清除待处理请求", "Clear pending request", "清除待處理請求"],
  assetCleared: ["已清除图片请求，草稿已保留。", "Image request cleared. Drafts kept.", "已清除圖片請求，草稿已保留。"],
  assetFeedbackPending: ["页面还有待处理的反馈。处理完成后再发送。", "This page has pending feedback. Try again after it is handled.", "頁面還有待處理的回饋。處理完成後再傳送。"],
  pickFailed: ["无法打开选择图片窗口，请粘贴图片路径或直链。", "The file picker could not open. Paste an image path or URL.", "無法開啟選擇圖片視窗，請貼上圖片路徑或直連。"],
  replaceSent: ["替换请求已发送，确认预览后才会应用。", "Replacement request sent. Review the preview before applying.", "替換請求已傳送，確認預覽後才會套用。"],
  replaceFailed: ["替换请求已保存，暂时无法发送（{code}）。请用同一来源再点「替换图片」。", "The replacement request was saved but could not be sent ({code}). Retry with the same image.", "替換請求已儲存，暫時無法傳送（{code}）。請用相同來源再點「替換圖片」。"],
  assetFeedbackSent: ["生成请求已发送。", "Generation request sent.", "產生請求已傳送。"],
  assetFeedbackFailed: ["生成请求已保存，暂时无法发送（{code}）。用同一个提示词再点「生成候选图」。", "The generation request was saved but could not be sent ({code}). Retry with the same prompt.", "產生請求已儲存，暫時無法傳送（{code}）。請用相同提示詞重試。"],
  reload: ["刷新", "Reload", "重新載入"],
  remove: ["移除这条批注", "Remove this annotation", "移除這則註解"],
  save: ["发送给 Agent", "Send to Agent", "傳送給 Agent"],
  pageFeedbackLabel: ["总体意见", "Overall feedback", "整體意見"],
  pageFeedbackHint: ["需要改结构、结局触发、数值或对白时，用「发送给 Agent」说明。意见框里的文字只用于沟通，不会直接写进游戏。", "To change structure, ending triggers, numbers, or dialogue, describe the change and select “Send to Agent”. The note goes to the agent for review.", "需要修改結構、結局觸發、數值或對白時，用「傳送給 Agent」說明。意見欄的文字只用於溝通，不會直接寫入遊戲。"],
  saveField: ["检查并保存", "Check and save", "檢查並儲存"],
  fieldUnchanged: ["字段没有修改。", "This field is unchanged.", "欄位沒有修改。"],
  fieldPending: ["等待字段保存结果。", "Field save pending.", "等待欄位儲存結果。"],
  fieldSaved: ["字段已保存。", "Field saved.", "欄位已儲存。"],
  fieldStale: ["头像已保存为独立外观。请让 Agent 更新人物和外观页后再编辑。", "Portrait saved as a separate appearance. Ask the agent to update the character and appearance pages before editing again.", "頭像已儲存為獨立外觀。請讓 Agent 更新人物和外觀頁後再編輯。"],
  fieldNeedsUpdate: ["请先更新文档", "Update the page first", "請先更新文件"],
  fieldConflict: ["页面与工程不一致，本次未修改工程。请让 Agent 更新文档后再试。", "This page is out of date. The project was unchanged. Ask the agent to update the page and try again.", "頁面與工程不一致，本次未修改工程。請讓 Agent 更新文件後再試。"],
  fieldError: ["字段保存失败。{message}", "Could not save the field. {message}", "欄位儲存失敗。{message}"],
  fieldNoReceipt: ["页面没有收到匹配的保存结果。", "The page received no matching saved value.", "頁面沒有收到相符的儲存結果。"],
  fieldTransportError: ["暂时无法提交保存请求（{code}）。请再点该字段的保存按钮。", "Could not submit the save request ({code}). Select the field’s save button again.", "暫時無法提交儲存請求（{code}）。請再次選取該欄位的儲存按鈕。"],
  comment: ["批注", "Comment", "註解"],
  delete: ["删除", "Delete", "刪除"],
  replace: ["替换", "Replace", "取代"],
  commentText: ["批注内容", "Comment text", "註解內容"],
  replacementText: ["替换为", "Replace with", "取代為"],
  add: ["添加批注", "Add annotation", "新增註解"],
  cancel: ["取消", "Cancel", "取消"],
  close: ["关闭", "Close", "關閉"],
  assetPreviewFailed: ["无法打开图片。", "Could not open the image.", "無法開啟圖片。"],
  annotations: ["{count} 条批注", "{count} annotations", "{count} 則註解"],
  annotation: ["{count} 条批注", "{count} annotation", "{count} 則註解"],
  selected: ["{kind}：{text}", "{kind}: {text}", "{kind}：{text}"],
  added: ["已添加。最后点『发送给 Agent』。", "Annotation added. Select “Send to Agent” when ready.", "已新增註解。完成後請選取「傳送給 Agent」。"],
  changedControl: ["选项已改。点『发送给 Agent』就行。", "Options updated. Select “Send to Agent” when ready.", "已更新選項。完成後請選取「傳送給 Agent」。"],
  removed: ["已移除。", "Annotation removed.", "已移除註解。"],
  empty: ["请填写总体意见、添加批注，或修改页面选项后再发送。", "Add feedback, an annotation, or a page change before sending.", "請填寫整體意見、新增註解，或變更頁面選項後再傳送。"],
  sending: ["正在发送…", "Sending…", "正在傳送…"],
  notifying: ["已写入页面。正在通知 agent…", "Feedback saved. Notifying the agent…", "已將回饋寫入頁面。正在通知 Agent…"],
  sent: ["已发送给 agent。它会读取反馈，再决定修改什么。", "Sent to the agent. It will review your feedback and decide what to change.", "已傳送給 Agent。它會閱讀回饋，再決定要修改哪些內容。"],
  sendBusy: ["已写入页面。agent 正在运行，稍等一下再点『发送给 Agent』。", "Feedback saved. The agent is busy. Try “Send to Agent” again in a moment.", "已將回饋寫入頁面。Agent 正在執行，請稍後再選取「傳送給 Agent」。"],
  sendNoSession: ["已写入页面。这个面板没挂到会话上：到对话里发送 /page-annotated。", "Feedback saved. This panel has no linked chat. Send /page-annotated in the chat.", "已將回饋寫入頁面。此面板未連結對話，請在對話中傳送 /page-annotated。"],
  sendNotAllowed: ["已写入页面。这个面板不能通知 agent：到对话里发送 /page-annotated。", "Feedback saved. This panel cannot notify the agent. Send /page-annotated in the chat.", "已將回饋寫入頁面。此面板無法通知 Agent，請在對話中傳送 /page-annotated。"],
  sendFailed: ["已写入页面。消息没发出去：到对话里发送 /page-annotated。", "Feedback saved, but the notification failed. Send /page-annotated in the chat.", "已將回饋寫入頁面。未能傳送通知，請在對話中傳送 /page-annotated。"],
  sendUnknown: ["已写入页面。发送失败（{code}）：到对话里发送 /page-annotated。", "Feedback saved, but the notification failed ({code}). Send /page-annotated in the chat.", "已將回饋寫入頁面。傳送失敗（{code}），請在對話中傳送 /page-annotated。"],
  readOnly: ["这个文件在 mod 之外，不能写入。", "This file is outside the mod and cannot be edited.", "此檔案位於模組以外，無法寫入。"],
  writeDenied: ["只能写 your_mods/ 里的文件。", "Only files in your_mods/ can be edited.", "只能寫入 your_mods/ 內的檔案。"],
  conflict: ["页面已被改动。关掉再打开这一页，重新标。", "The page has changed. Close and reopen it to annotate the latest version.", "頁面已變更。請關閉再重新開啟，然後在最新版本上新增註解。"],
  tooLargeToSave: ["页面文件太大，写不下。", "The page is too large to save.", "頁面檔案太大，無法儲存。"],
  saveUnknown: ["发送失败：{code}", "Could not save feedback: {code}", "無法儲存回饋：{code}"],
  readDenied: ["这个文件不在编辑器的读取范围内。", "This file is outside the editor’s read scope.", "此檔案不在編輯器的讀取範圍內。"],
  readFailed: ["无法读取这个页面。", "Could not read this page.", "無法讀取此頁面。"],
  tooLargeToRead: ["页面文件太大，无法打开。", "The page is too large to open.", "頁面檔案太大，無法開啟。"],
  readUnknown: ["无法打开页面：{code}", "Could not open the page: {code}", "無法開啟頁面：{code}"],
  rewritten: ["页面已被重写：已是最新版。", "Page rewritten. The latest version is open.", "頁面已重寫，目前顯示最新版本。"],
  reloaded: ["已重新载入：已是最新版。", "Page reloaded. The latest version is open.", "頁面已重新載入，目前顯示最新版本。"],
  reloadedDropped: ["已重新载入，未保存的修改已放弃。", "Page reloaded. Unsaved changes were discarded.", "已重新載入，未儲存的修改已捨棄。"],
  previous: ["上一轮的批注已显示。", "Previous annotations are visible.", "已顯示上一輪的註解。"],
  ready: ["选中文字后可以标批注。", "Select text to annotate it.", "選取文字後即可新增註解。"],
};

let localeIndex = 0;

function t(key, values = {}) {
  return messages[key][localeIndex].replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

function setEditorLanguage(language) {
  const index = locales.indexOf(language);
  if (index === -1 || index === localeIndex) return false;
  localeIndex = index;
  document.documentElement.lang = language;
  document.title = t("title");
  document.querySelectorAll("[data-text]").forEach((element) => {
    // The page may contain its own data-text attributes.
    if (!element.closest("#page")) element.textContent = t(element.dataset.text);
  });
  return true;
}
