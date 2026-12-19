"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signOutWithPushSession } from "@/lib/supabase/logout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldDescription } from "@/components/ui/field-description";
import { Badge } from "@/components/ui/badge";
import { MemberSessionField, SESSION_PRESETS } from "@/components/member-session-field";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { updateMyProfileAction } from "./actions";
import { DeleteAccountSection } from "./delete-account-section";
import { LoginMethodsSection } from "./login-methods-section";
import type { LoginIdentity } from "@/lib/auth/login-methods";
import { startSocialIdentityLinkAction, unlinkSocialIdentityAction } from "./login-method-actions";
import { isSocialProvider, type SocialProvider } from "@/lib/auth/social-providers";
import { getIdentityLinkErrorMessage } from "@/lib/auth/identity-linking";
import { toast } from "@/components/ui/sonner";
import { LeaveConfirmDialog, useUnsavedChangesWarning } from "@/components/ui/leave-confirm-dialog";
import { User, Mail, Sparkles, ShieldCheck, Crown, Clock, LogOut, AlertCircle } from "lucide-react";
import { PositiveStatusIcon as CheckCircle2 } from "@/components/ui/status-icons";

export interface ProfileUser {
  id: string;
  email: string | null;
  name: string;
  generation: number | null;
  part: string | null;
  status: string;
  applied_at: string;
  approved_at: string | null;
}

interface ProfileFormProps {
  user: ProfileUser;
  isAdmin: boolean;
  identities: LoginIdentity[];
  identityLinkResult?: string;
}

export function ProfileForm({ user, isAdmin, identities, identityLinkResult }: ProfileFormProps) {
  const router = useRouter();
  const [name, setName] = useState(user.name || "");
  const [generation, setGeneration] = useState(
    user.generation ? String(user.generation) : ""
  );

  const initialPart = user.part?.trim() || "";
  const isInitialPreset = SESSION_PRESETS.some((preset) => preset === initialPart);

  const [selectedPreset, setSelectedPreset] = useState<string>(
    initialPart ? (isInitialPreset ? initialPart : "직접 입력") : ""
  );
  const [customPart, setCustomPart] = useState<string>(
    initialPart && !isInitialPreset ? initialPart : ""
  );
  const [isPending, startTransition] = useTransition();
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [linkingProvider, setLinkingProvider] = useState<SocialProvider | null>(null);
  const isLinking = linkingProvider !== null;
  const [identityLinkError, setIdentityLinkError] = useState<string | null>(null);
  const linkingRef = useRef(false);
  const [unlinkTarget, setUnlinkTarget] = useState<LoginIdentity | null>(null);
  const [isUnlinking, setIsUnlinking] = useState(false);
  const unlinkingRef = useRef(false);
  const [identitySuccessMessage, setIdentitySuccessMessage] = useState<string | null>(null);
  const [isRefreshingMethods, startMethodsRefresh] = useTransition();
  const isManagingLoginMethods = isLinking || isUnlinking || isRefreshingMethods || Boolean(unlinkTarget);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const currentPart = selectedPreset === "직접 입력" ? customPart.trim() : selectedPreset;

  const isDirty =
    name.trim() !== (user.name || "") ||
    generation.trim() !== (user.generation ? String(user.generation) : "") ||
    currentPart !== initialPart;

  const {
    showLeaveModal,
    cancelLeave,
    confirmLeave,
    markSubmitting,
    triggerConfirm,
    isSubmittingRef,
  } = useUnsavedChangesWarning({ isDirty });

  useEffect(() => {
    const restoreAfterBackNavigation = (event: PageTransitionEvent) => {
      if (!event.persisted || !linkingRef.current) return;
      linkingRef.current = false;
      isSubmittingRef.current = false;
      setLinkingProvider(null);
    };
    window.addEventListener("pageshow", restoreAfterBackNavigation);
    return () => window.removeEventListener("pageshow", restoreAfterBackNavigation);
  }, [isSubmittingRef]);

  const handleLinkSocial = (provider: SocialProvider) => {
    if (isPending || isDeleting || isLoggingOut || isManagingLoginMethods || linkingRef.current || unlinkingRef.current) return;
    triggerConfirm(async () => {
      if (linkingRef.current) return;
      // The shared leave dialog marks navigation before invoking this action.
      // Keep unsaved-change protection until the provider URL is ready.
      isSubmittingRef.current = false;
      linkingRef.current = true;
      setLinkingProvider(provider);
      setIdentityLinkError(null);
      setIdentitySuccessMessage(null);

      try {
        const result = await startSocialIdentityLinkAction(user.id, provider);
        if (!result.ok) {
          isSubmittingRef.current = false;
          setIdentityLinkError(result.error);
          linkingRef.current = false;
          setLinkingProvider(null);
          return;
        }
        markSubmitting();
        window.location.assign(result.url);
      } catch {
        isSubmittingRef.current = false;
        linkingRef.current = false;
        setLinkingProvider(null);
        setIdentityLinkError(getIdentityLinkErrorMessage("failed"));
      }
    });
  };

  const handleRequestUnlink = (identityId: string) => {
    if (isPending || isDeleting || isLoggingOut || isManagingLoginMethods || linkingRef.current || unlinkingRef.current) return;
    const identity = identities.find((item) => item.id === identityId && isSocialProvider(item.provider));
    if (!identity?.canUnlink) return;
    setIdentityLinkError(null);
    setIdentitySuccessMessage(null);
    setUnlinkTarget(identity);
  };

  const handleCancelUnlink = () => {
    if (unlinkingRef.current) return;
    setUnlinkTarget(null);
  };

  const handleConfirmUnlink = async () => {
    if (!unlinkTarget || isPending || isDeleting || isLoggingOut || isLinking || isRefreshingMethods || linkingRef.current || unlinkingRef.current) return;
    const identity = identities.find((item) => item.id === unlinkTarget.id && isSocialProvider(item.provider));
    if (!identity?.canUnlink) {
      setIdentityLinkError(identity?.unlinkDisabledReason || "연결된 로그인 수단을 다시 확인해 주세요.");
      return;
    }

    unlinkingRef.current = true;
    setIsUnlinking(true);
    setIdentityLinkError(null);
    setIdentitySuccessMessage(null);
    try {
      const result = await unlinkSocialIdentityAction(user.id, identity.id);
      if (!result.ok) {
        setIdentityLinkError(result.error);
        return;
      }
      setIdentitySuccessMessage(result.message);
      setUnlinkTarget(null);
      startMethodsRefresh(() => router.refresh());
    } catch {
      setIdentityLinkError("로그인 수단 연결을 해제하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      unlinkingRef.current = false;
      setIsUnlinking(false);
    }
  };

  const handleLogout = () => {
    if (isPending || isDeleting || isLoggingOut || isManagingLoginMethods) return;
    triggerConfirm(async () => {
      setIsLoggingOut(true);
      try {
        await signOutWithPushSession();
        markSubmitting();
        router.push("/auth/login");
        router.refresh();
      } catch {
        isSubmittingRef.current = false;
        toast.error("로그아웃에 실패했습니다. 다시 시도해 주세요.");
      } finally {
        setIsLoggingOut(false);
      }
    });
  };

  const handlePresetSelect = (preset: string) => {
    if (selectedPreset === preset) {
      // 이미 선택된 항목 재클릭 시 선택 해제
      setSelectedPreset("");
      setCustomPart("");
    } else {
      setSelectedPreset(preset);
      if (preset !== "직접 입력") {
        setCustomPart("");
      }
    }
  };

  const handleClearSession = () => {
    setSelectedPreset("");
    setCustomPart("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending || isDeleting || isLoggingOut || isManagingLoginMethods) return;
    setMessage(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error("이름(실명)을 입력해 주세요.");
      setMessage({ type: "error", text: "이름(실명)을 입력해 주세요." });
      return;
    }

    const genNum = parseInt(generation, 10);
    if (isNaN(genNum) || genNum < 1) {
      toast.error("올바른 기수를 입력해 주세요. (1 이상의 숫자)");
      setMessage({
        type: "error",
        text: "올바른 기수를 입력해 주세요. (1 이상의 숫자)",
      });
      return;
    }

    let finalPart: string | null = null;
    if (selectedPreset === "직접 입력") {
      finalPart = customPart.trim() || null;
    } else if (selectedPreset) {
      finalPart = selectedPreset;
    }

    startTransition(async () => {
      const res = await updateMyProfileAction(
        trimmedName,
        genNum,
        finalPart
      );

      if (res.ok) {
        markSubmitting();
        router.refresh();
        toast.success(res.message || "회원 정보가 성공적으로 수정되었습니다.");
        setMessage({
          type: "success",
          text: res.message || "회원 정보가 성공적으로 수정되었습니다.",
        });
      } else {
        toast.error(res.error || "수정에 실패했습니다.");
        setMessage({ type: "error", text: res.error || "수정에 실패했습니다." });
      }
    });
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return "-";
    const d = new Date(isoString);
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(
      d.getDate()
    ).padStart(2, "0")}`;
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">프로필</h1>
        <Button asChild variant="outline" size="sm"><Link href="/profile/settings">개인 설정</Link></Button>
      </header>
      {/* 1. 상단 프로필 요약 카드 */}
      <Card className="border-border/60 shadow-sm overflow-hidden bg-gradient-to-br from-card to-card/90">
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-xs">
                <User className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold tracking-tight text-foreground">
                    {user.name || "회원"}
                  </h1>
                  {user.generation && (
                    <Badge variant="secondary" className="font-semibold text-xs px-2 py-0.5">
                      {user.generation}기
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                  <Mail className="w-3.5 h-3.5 text-muted-foreground/70" />
                  <span>{user.email || "이메일 정보 없음"}</span>
                </div>
              </div>
            </div>

            {/* 승인 상태 뱃지 및 관리자 뱃지 */}
            <div className="flex flex-wrap sm:flex-col sm:items-end gap-1.5 self-stretch sm:self-auto justify-start">
              {/* 단일 상태 뱃지 (회원 / 승인 대기 중) */}
              {user.status === "approved" ? (
                <Badge
                  variant="outline"
                  className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-semibold text-xs py-1 px-2.5 gap-1"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  회원
                </Badge>
              ) : user.status === "pending" ? (
                <Badge
                  variant="outline"
                  className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 font-semibold text-xs py-1 px-2.5 gap-1"
                >
                  <Clock className="w-3.5 h-3.5" />
                  승인 대기 중
                </Badge>
              ) : (
                <Badge variant="destructive" className="text-xs py-1 px-2.5">
                  가입 반려
                </Badge>
              )}

              {/* 관리자일 경우 관리자 뱃지 추가 표시 */}
              {isAdmin && (
                <Badge
                  variant="outline"
                  className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30 font-semibold text-xs py-1 px-2.5 gap-1"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-500" />
                  관리자
                </Badge>
              )}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-border/40 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-muted-foreground">
            <div>
              <span className="block text-[11px] text-muted-foreground/70">현재 담당 세션</span>
              <span className="font-medium text-foreground">
                {user.part || "세션 미지정"}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-muted-foreground/70">신청 일시</span>
              <span className="font-medium text-foreground">
                {formatDate(user.applied_at)}
              </span>
            </div>
            {user.approved_at && (
              <div>
                <span className="block text-[11px] text-muted-foreground/70">승인 일시</span>
                <span className="font-medium text-foreground">
                  {formatDate(user.approved_at)}
                </span>
              </div>
            )}
          </div>
          <div className="mt-4 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              pending={isLoggingOut}
              disabled={isPending || isDeleting || isManagingLoginMethods}
              onClick={handleLogout}
              className="h-9 gap-2"
            >
              <LogOut className="size-4" aria-hidden="true" />
              로그아웃
            </Button>
          </div>
        </CardContent>
      </Card>

      <LoginMethodsSection
        identities={identities}
        result={identityLinkResult}
        error={identityLinkError}
        successMessage={identitySuccessMessage}
        linkingProvider={linkingProvider}
        isUnlinking={isUnlinking}
        disabled={isPending || isDeleting || isLoggingOut || isRefreshingMethods}
        unlinkTarget={unlinkTarget}
        onLinkSocial={handleLinkSocial}
        onRequestUnlink={handleRequestUnlink}
        onCancelUnlink={handleCancelUnlink}
        onConfirmUnlink={handleConfirmUnlink}
      />

      {/* 2. 회원 정보 수정 폼 카드 */}
      <Card className="border-border/60 shadow-sm">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            내 정보 수정
          </CardTitle>
        </CardHeader>

        <CardContent>
          <fieldset disabled={isDeleting || isLoggingOut || isManagingLoginMethods} className="min-w-0">
          <form
            id="profile-update-form"
            onSubmit={handleSubmit}
            className="space-y-5"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const target = e.target as HTMLElement | null;
                if (target && target.tagName === "INPUT") {
                  const input = target as HTMLInputElement;
                  if (!["button", "submit", "reset"].includes(input.type)) {
                    e.preventDefault();
                  }
                }
              }
            }}
          >
            {/* 알림 메시지 */}
            {message && (
              <div
                className={`p-3.5 rounded-lg text-xs font-medium flex items-center gap-2 border ${
                  message.type === "success"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                    : "bg-destructive/10 text-destructive border-destructive/20"
                }`}
              >
                {message.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{message.text}</span>
              </div>
            )}

            {/* 계정 이메일 (읽기 전용) */}
            <div className="space-y-2">
              <div className="space-y-1">
                <Label htmlFor="userEmail" className="block text-xs font-semibold leading-4">
                  계정 이메일
                </Label>
                <FieldDescription id="userEmail-help">
                  계정 이메일은 보안상 직접 변경할 수 없습니다.
                </FieldDescription>
              </div>
              <Input
                id="userEmail"
                value={user.email || "이메일 정보 없음"}
                disabled
                aria-describedby="userEmail-help"
                className="bg-muted/40 text-muted-foreground text-xs font-mono h-9 cursor-not-allowed"
              />
            </div>

            {/* 이름(실명) */}
            <div className="space-y-1.5">
              <Label htmlFor="userName" className="text-xs font-semibold flex items-center gap-1">
                이름 (실명) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="userName"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="본인의 실명을 입력해 주세요"
                className="h-10"
                required
              />
            </div>

            {/* 기수 */}
            <div className="space-y-2">
              <div className="space-y-1">
                <Label htmlFor="userGen" className="flex items-center gap-1 text-xs font-semibold leading-4">
                  기수 <span className="text-destructive">*</span>
                </Label>
                <FieldDescription id="userGen-help">
                  소크나 입부 기수를 입력해 주세요.
                </FieldDescription>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  id="userGen"
                  aria-describedby="userGen-help"
                  type="number"
                  min="1"
                  value={generation}
                  onChange={(e) => setGeneration(e.target.value)}
                  placeholder="예: 40"
                  className="h-10 w-36"
                  required
                />
                <span className="text-sm font-medium text-muted-foreground">기</span>
              </div>
            </div>

            <MemberSessionField
              selectedPreset={selectedPreset}
              customPart={customPart}
              onPresetChange={handlePresetSelect}
              onCustomPartChange={setCustomPart}
              onClear={handleClearSession}
              required={false}
              disabled={isDeleting || isLoggingOut || isManagingLoginMethods}
            />

          </form>
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-6 pt-6">
            <DeleteAccountSection
              disabled={isPending || isLoggingOut || isManagingLoginMethods}
              onPendingChange={setIsDeleting}
              onDeleted={markSubmitting}
            />
            <Button
              type="submit"
              form="profile-update-form"
              pending={isPending}
              disabled={isDeleting || isLoggingOut || isManagingLoginMethods}
              className="ml-auto h-10 w-auto min-w-32 bg-primary text-primary-foreground font-semibold shadow-sm"
            >
              변경사항 저장하기
            </Button>
          </div>
        </CardContent>
      </Card>

      <LeaveConfirmDialog
        isOpen={showLeaveModal}
        title="페이지를 벗어나시겠습니까?"
        description="회원 정보 수정 중 변경된 내용이 저장되지 않았습니다. 지금 페이지를 벗어나면 변경사항이 모두 사라집니다."
        onClose={cancelLeave}
        onConfirm={confirmLeave}
      />
    </div>
  );
}
