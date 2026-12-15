import React, { useEffect, useState } from "react";
import { Eye, EyeOff, KeyRound, X } from "lucide-react";
import { LLM_MODELS, LlmConfig, LlmModelId } from "../utils/llmClient";

interface Props {
  open: boolean;
  config: LlmConfig;
  onClose: () => void;
  onConfirm: (next: LlmConfig) => void;
}

export function LlmConfigModal({ open, config, onClose, onConfirm }: Props) {
  const [draftKey, setDraftKey] = useState(config.apiKey);
  const [draftModel, setDraftModel] = useState<LlmModelId>(config.model);
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setDraftKey(config.apiKey);
      setDraftModel(config.model);
      setError("");
    }
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftKey.trim();
    if (!trimmed) {
      setError("请先手工输入 API-Key，所有大模型调用均需有效密钥。");
      return;
    }
    onConfirm({
      model: draftModel,
      apiKey: trimmed,
      confirmed: true,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101828]/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="llm-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white border border-[#E4E7EC] rounded-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#EAECF0] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
            <h3
              id="llm-modal-title"
              className="text-[15px] font-semibold text-[#182230]"
            >
              大模型配置与浏览器直连设置
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#667085] hover:bg-[#F2F4F7]"
            aria-label="关闭设置对话框"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-6 space-y-5">
          {/* Step 1: Manual API-Key input */}
          <div className="space-y-2">
            <label
              htmlFor="llm-api-key-input"
              className="block text-xs font-semibold text-[#182230]"
            >
              1. 手工输入 API-Key（必填）
            </label>
            <div className="relative">
              <input
                id="llm-api-key-input"
                type={showKey ? "text" : "password"}
                value={draftKey}
                onChange={(e) => {
                  setDraftKey(e.target.value);
                  if (error) setError("");
                }}
                placeholder={
                  draftModel === "gemini-3-flash"
                    ? "请输入 Google Gemini API-Key (AIza...)"
                    : "请输入 DeepSeek API-Key (sk-...)"
                }
                autoComplete="off"
                className="w-full rounded-lg border border-[#D0D5DD] pl-3 pr-9 py-2 text-xs font-mono-num text-[#182230] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#667085] hover:text-[#182230]"
                aria-label={showKey ? "隐藏 API-Key" : "显示 API-Key"}
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-[#667085] leading-relaxed">
              密钥仅保存在当前浏览器会话内存中用于直连对应大模型接口，不会写入代码或上传至 GitHub 仓库；请勿在公共设备保存您的个人密钥。
            </p>
          </div>

          {/* Step 2: Select between 2 LLMs */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#182230]">
              2. 选择大模型
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {LLM_MODELS.map((m) => {
                const selected = draftModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setDraftModel(m.id)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      selected
                        ? "border-[#1D4ED8] bg-[#EFF4FF]"
                        : "border-[#EAECF0] bg-[#FAFBFD] hover:border-[#CBD5E1]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold font-mono-num ${
                          selected ? "text-[#1D4ED8]" : "text-[#182230]"
                        }`}
                      >
                        {m.label}
                      </span>
                      <span className="text-[11px] text-[#667085]">
                        {m.provider}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#475467] mt-1">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {error ? (
            <div className="p-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C]">
              {error}
            </div>
          ) : null}

          {/* Step 3: Confirm model */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#EAECF0]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-[#D0D5DD] bg-white text-xs font-medium text-[#344054] hover:bg-[#F9FAFB]"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs font-medium hover:bg-[#1E40AF] transition-colors"
            >
              3. 确认大模型
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
