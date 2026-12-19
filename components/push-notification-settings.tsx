"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "@/components/ui/sonner";
import { requestNotificationPermission } from "@/lib/firebase/push-permission";
import {
	checkPushDeviceForSettings,
	disablePushDevice,
	enablePushDevice,
	getPushDeviceSnapshot,
	getServerPushDeviceSnapshot,
	subscribePushDevice,
} from "@/lib/firebase/push-device";

export function usePushNotificationDevice(userId: string, initialMarketingOptIn: boolean) {
	const device = useSyncExternalStore(subscribePushDevice, getPushDeviceSnapshot, getServerPushDeviceSnapshot);
	const belongsToUser = device.userId === userId;
	const hasMarketingConsent = belongsToUser && (device.hasMarketingConsent ?? initialMarketingOptIn);
	const [isPending, setIsPending] = useState(false);

	useEffect(() => {
		void checkPushDeviceForSettings(userId, initialMarketingOptIn);
	}, [userId, initialMarketingOptIn]);

	const enablePush = async () => {
		if (isPending) return false;
		setIsPending(true);
		try {
			const permissionResult = await requestNotificationPermission();
			if (permissionResult.error) throw new Error(permissionResult.error);
			await enablePushDevice();
			toast.success("이 기기에서 푸시 알림을 받습니다.");
			return true;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "푸시 알림 설정에 실패했습니다.");
			return false;
		} finally {
			setIsPending(false);
		}
	};

	const disablePush = async () => {
		if (isPending) return false;
		setIsPending(true);
		try {
			await disablePushDevice();
			toast.success("이 기기의 푸시 알림을 해제했습니다.");
			return true;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "푸시 알림 해제에 실패했습니다.");
			return false;
		} finally {
			setIsPending(false);
		}
	};

	return {
		permission: device.permission,
		enabled: belongsToUser && hasMarketingConsent && device.permission === "granted" && device.hasRegisteredToken,
		hasRegisteredToken: belongsToUser && device.hasRegisteredToken,
		hasMarketingConsent,
		isPending: isPending || device.isChecking,
		enablePush,
		disablePush,
	};
}
