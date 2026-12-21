import { updateSettings } from "@/api/settings"
import { SettingsTab } from "@/components/settings-tab"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Combobox } from "@/components/ui/combobox"
import {
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useAuth } from "@/hooks/useAuth"
import { useNotification } from "@/hooks/useNotfication"
import useSetting from "@/hooks/useSetting"
import { asOptionalField } from "@/lib/utils"
import { nezhaLang, settingCoverageTypes } from "@/types"
import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { Link, Navigate } from "react-router-dom"
import { toast } from "sonner"
import { z } from "zod"

const periods = ["15m", "1h", "6h", "1d", "7d", "30d"] as const
const intervals = [5, 10, 15, 30]
const settingFormSchema = z.object({
    tsdb: z
        .object({
            history_periods: z.array(z.enum(periods)).min(1),
            default_period: z.string().optional(),
            dedup_interval: z.number().refine((value) => intervals.includes(value)),
            retention_days: z.coerce.number().int().min(1).max(65535),
        })
        .refine(
            (value) =>
                !value.default_period ||
                value.history_periods.some((period) => period === value.default_period),
        )
        .optional(),
    dns_servers: asOptionalField(z.string()),
    ignored_ip_notification: asOptionalField(z.string()),
    ip_change_notification_group_id: z.coerce.number().int().min(0),
    cover: z.coerce.number().int().min(1),
    online_stats_days: z.coerce.number().int().min(7).max(3650),
    site_name: z.string().min(1),
    language: z.string().min(2),
    install_host: asOptionalField(z.string()),
    dashboard_host: asOptionalField(z.string()),
    reserved_hosts: asOptionalField(z.string()),
    nat_member_domains: z.string(),
    custom_code: asOptionalField(z.string()),
    custom_code_dashboard: asOptionalField(z.string()),
    web_real_ip_header: asOptionalField(z.string()),
    agent_real_ip_header: asOptionalField(z.string()),

    tls: asOptionalField(z.boolean()),
    enable_ip_change_notification: asOptionalField(z.boolean()),
    enable_plain_ip_in_notification: asOptionalField(z.boolean()),
    enable_mcp: asOptionalField(z.boolean()),
})

export default function SettingsPage() {
    const { t, i18n } = useTranslation()
    const { data: config, mutate } = useSetting()
    const { profile, loading: authLoading } = useAuth()

    const { notifierGroup } = useNotification()
    const ngroupList = notifierGroup?.map((ng) => ({
        value: `${ng.group.id}`,
        label: ng.group.name,
    })) || [{ value: "", label: "" }]

    const isAdmin = profile?.role === 0
    const activeTheme = config?.frontend_templates?.find(
        (template) => !template.is_admin && template.path === config?.config?.user_template,
    )

    // 所有 hooks 必须在条件 return 之前调用，否则违反 rules-of-hooks。
    const form = useForm({
        resolver: zodResolver(settingFormSchema) as any,
        defaultValues: config
            ? {
                  ...config.config,
                  // 兼容尚未包含 online_stats_days 的旧后端：字段缺省时回退
                  // 默认值，避免必填校验拦截其他设置的提交
                  online_stats_days: config.config?.online_stats_days ?? 7,
                  nat_member_domains: (config.config?.nat_member_domains ?? []).join("\n"),
              }
            : {
                  ip_change_notification_group_id: 0,
                  cover: 1,
                  online_stats_days: 7,
                  nat_member_domains: "",
                  site_name: "",
                  language: "",
              },
        resetOptions: {
            keepDefaultValues: false,
        },
    })

    useEffect(() => {
        if (config?.config) {
            // 与 defaultValues 同一兼容口径：旧后端缺字段时回退默认值
            form.reset({
                ...config.config,
                online_stats_days: config.config?.online_stats_days ?? 7,
                nat_member_domains: (config.config?.nat_member_domains ?? []).join("\n"),
            })
        }
    }, [config?.config, form])

    if (authLoading) {
        return null
    }
    if (!isAdmin) {
        return <Navigate to="/dashboard/settings/api-tokens" replace />
    }

    const saved = config?.config?.tsdb
    const active = config?.active_tsdb
    const pending =
        active &&
        saved &&
        (active.retention_days !== saved.retention_days ||
            active.dedup_interval !== saved.dedup_interval)
    const history = form.watch("tsdb")
    const onSubmit = async (values: any) => {
        if (
            saved &&
            values.tsdb?.retention_days < saved.retention_days &&
            !window.confirm(t("History.Shorten"))
        )
            return
        try {
            await updateSettings({
                ...values,
                // The backend requires the theme; send the one the frontend
                // page last saved, never a stale form value.
                user_template: config?.config?.user_template || "user-dist",
                // Send [] when cleared: omitting the field preserves the server's previous policy.
                nat_member_domains: values.nat_member_domains
                    .split("\n")
                    .map((domain: string) => domain.trim())
                    .filter(Boolean),
            })
            form.reset()
            await mutate()
        } catch (e) {
            toast(t("Error"), {
                description: t("Results.ErrorFetchingResource", {
                    error: e?.toString(),
                }),
            })
            return
        }
        if (values.language != i18n.language) {
            i18n.changeLanguage(values.language)
        }
        toast(t("Success"))
    }

    return (
        <div className="px-3">
            <SettingsTab className="mt-6 mb-4 w-full" />
            <div>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-2 my-2">
                        <FormField
                            control={form.control}
                            name="site_name"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("SiteName")}</FormLabel>
                                    <FormControl>
                                        <Input {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="language"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("Language")}</FormLabel>
                                    <FormControl>
                                        <Select onValueChange={field.onChange} value={field.value}>
                                            <FormControl>
                                                <SelectTrigger>
                                                    <SelectValue />
                                                </SelectTrigger>
                                            </FormControl>
                                            <SelectContent>
                                                {Object.entries(nezhaLang).map(([k, v]) => (
                                                    <SelectItem key={k} value={k}>
                                                        {v}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        {/* The theme is chosen on the frontend page, which also installs
                            and rolls back themes; a second picker here duplicated it. */}
                        <div className="space-y-2" data-testid="settings-user-theme">
                            <Label>{t("Theme")}</Label>
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
                                <div className="flex flex-wrap items-center gap-2 text-sm">
                                    <span className="font-medium">
                                        {activeTheme?.name ?? config?.config?.user_template}
                                    </span>
                                    {activeTheme?.author && (
                                        <span className="text-muted-foreground">
                                            {t("Author")}: {activeTheme.author}
                                        </span>
                                    )}
                                    {activeTheme && (
                                        <span
                                            className={
                                                activeTheme.is_official
                                                    ? "rounded-md bg-blue-100 px-1.5 py-0.5 text-xs text-blue-800"
                                                    : "rounded-md bg-red-100 px-1.5 py-0.5 text-xs text-red-800"
                                            }
                                        >
                                            {activeTheme.is_official
                                                ? t("Official")
                                                : t("Community")}
                                        </span>
                                    )}
                                </div>
                                <Button asChild variant="outline" size="sm">
                                    <Link to="/dashboard/settings/frontends">
                                        {t("FrontendManager.ManageThemes")}
                                    </Link>
                                </Button>
                            </div>
                        </div>
                        <FormField
                            control={form.control}
                            name="custom_code"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("CustomCodes")}</FormLabel>
                                    <FormControl>
                                        <Textarea className="resize-y min-h-48" {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="custom_code_dashboard"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("CustomCodesDashboard")}</FormLabel>
                                    <FormControl>
                                        <Textarea className="resize-y min-h-48" {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="install_host"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("DashboardOriginalHost")}</FormLabel>
                                    <FormControl>
                                        <Input {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="dashboard_host"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("DashboardHost")}</FormLabel>
                                    <FormControl>
                                        <Input {...field} />
                                    </FormControl>
                                    <FormDescription>{t("DashboardHostHint")}</FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="reserved_hosts"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("ReservedHosts")}</FormLabel>
                                    <FormControl>
                                        <Input {...field} />
                                    </FormControl>
                                    <FormDescription>{t("ReservedHostsHint")}</FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="nat_member_domains"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("NATMemberDomains")}</FormLabel>
                                    <FormControl>
                                        <Textarea placeholder="tunnel.example.com" {...field} />
                                    </FormControl>
                                    <FormDescription>{t("NATMemberDomainsHint")}</FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="tls"
                            render={({ field }) => (
                                <FormItem className="flex items-center space-x-2">
                                    <FormControl>
                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                checked={field.value}
                                                onCheckedChange={field.onChange}
                                            />
                                            <Label className="text-sm">{t("ConfigTLS")}</Label>
                                        </div>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="dns_servers"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>
                                        {t("CustomPublicDNSNameserversforDDNS") +
                                            " " +
                                            t("SeparateWithComma")}
                                    </FormLabel>
                                    <FormControl>
                                        <Input {...field} />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="web_real_ip_header"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("WebRealIPHeader")}</FormLabel>
                                    <FormControl>
                                        <div className="flex items-center">
                                            <Input
                                                disabled={field.value == "NZ::Use-Peer-IP"}
                                                className="w-1/2"
                                                placeholder="CF-Connecting-IP"
                                                {...field}
                                            />
                                            <Checkbox
                                                checked={field.value == "NZ::Use-Peer-IP"}
                                                className="ml-2"
                                                onCheckedChange={(checked) => {
                                                    form.setValue(
                                                        "web_real_ip_header",
                                                        checked ? "NZ::Use-Peer-IP" : "",
                                                    )
                                                }}
                                            />
                                            <FormLabel className="font-normal ml-2">
                                                {t("UseDirectConnectingIP")}
                                            </FormLabel>
                                        </div>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="agent_real_ip_header"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("AgentRealIPHeader")}</FormLabel>
                                    <FormControl>
                                        <div className="flex items-center">
                                            <Input
                                                disabled={field.value == "NZ::Use-Peer-IP"}
                                                className="w-1/2"
                                                placeholder="CF-Connecting-IP"
                                                {...field}
                                            />
                                            <Checkbox
                                                checked={field.value == "NZ::Use-Peer-IP"}
                                                className="ml-2"
                                                onCheckedChange={(checked) => {
                                                    form.setValue(
                                                        "agent_real_ip_header",
                                                        checked ? "NZ::Use-Peer-IP" : "",
                                                    )
                                                }}
                                            />
                                            <FormLabel className="font-normal ml-2">
                                                {t("UseDirectConnectingIP")}
                                            </FormLabel>
                                        </div>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormItem>
                            <FormLabel>{t("IPChangeNotification")}</FormLabel>
                            <Card className="w-full">
                                <CardContent>
                                    <div className="flex flex-col space-y-4 mt-4">
                                        <FormField
                                            control={form.control}
                                            name="cover"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>{t("Coverage")}</FormLabel>
                                                    <Select
                                                        onValueChange={field.onChange}
                                                        value={`${field.value}`}
                                                    >
                                                        <FormControl>
                                                            <SelectTrigger>
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                        </FormControl>
                                                        <SelectContent>
                                                            {Object.entries(
                                                                settingCoverageTypes,
                                                            ).map(([k, v]) => (
                                                                <SelectItem key={k} value={k}>
                                                                    {v}
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                        <FormField
                                            control={form.control}
                                            name="ignored_ip_notification"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>
                                                        {t("SpecificServers") +
                                                            " " +
                                                            t("SeparateWithComma")}
                                                    </FormLabel>
                                                    <FormControl>
                                                        <Input placeholder="1,2,3" {...field} />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                        <FormField
                                            control={form.control}
                                            name="ip_change_notification_group_id"
                                            render={({ field }) => (
                                                <FormItem>
                                                    <FormLabel>{t("NotifierGroup")}</FormLabel>
                                                    <FormControl>
                                                        <Combobox
                                                            placeholder={t("Search")}
                                                            options={ngroupList}
                                                            onValueChange={field.onChange}
                                                            defaultValue={field.value?.toString()}
                                                        />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                        <FormField
                                            control={form.control}
                                            name="enable_ip_change_notification"
                                            render={({ field }) => (
                                                <FormItem className="flex items-center space-x-2">
                                                    <FormControl>
                                                        <div className="flex items-center gap-2">
                                                            <Checkbox
                                                                checked={field.value}
                                                                onCheckedChange={field.onChange}
                                                            />
                                                            <Label className="text-sm">
                                                                {t("Enable")}
                                                            </Label>
                                                        </div>
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                    </div>
                                </CardContent>
                            </Card>
                        </FormItem>
                        <FormField
                            control={form.control}
                            name="enable_plain_ip_in_notification"
                            render={({ field }) => (
                                <FormItem className="flex items-center space-x-2">
                                    <FormControl>
                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                checked={field.value}
                                                onCheckedChange={field.onChange}
                                            />
                                            <Label className="text-sm">
                                                {t("FullIPNotification")}
                                            </Label>
                                        </div>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="enable_mcp"
                            render={({ field }) => (
                                <FormItem className="flex items-center space-x-2">
                                    <FormControl>
                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                checked={field.value}
                                                onCheckedChange={field.onChange}
                                            />
                                            <Label className="text-sm">{t("EnableMCP")}</Label>
                                        </div>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="online_stats_days"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>{t("OnlineStatsDays")}</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="number"
                                            min={7}
                                            max={3650}
                                            placeholder="7"
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormDescription>{t("OnlineStatsDaysHint")}</FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        {saved && history && (
                            <fieldset className="space-y-3 rounded-lg border p-4">
                                <legend className="px-1 font-medium">{t("History.Title")}</legend>
                                <p className="text-sm text-muted-foreground">{t("History.Hint")}</p>
                                <div className="flex flex-wrap gap-4">
                                    {periods.map((period) => {
                                        const checked = history.history_periods.includes(period)
                                        return (
                                            <Label key={period} className="flex items-center gap-2">
                                                <Checkbox
                                                    checked={checked}
                                                    disabled={
                                                        checked &&
                                                        history.history_periods.length === 1
                                                    }
                                                    onCheckedChange={(enabled) => {
                                                        const next = periods.filter((p) =>
                                                            p === period
                                                                ? enabled
                                                                : history.history_periods.includes(
                                                                      p,
                                                                  ),
                                                        )
                                                        form.setValue(
                                                            "tsdb.history_periods",
                                                            next,
                                                            { shouldDirty: true },
                                                        )
                                                        if (
                                                            !enabled &&
                                                            history.default_period === period
                                                        )
                                                            form.setValue(
                                                                "tsdb.default_period",
                                                                "",
                                                                { shouldDirty: true },
                                                            )
                                                    }}
                                                />
                                                {period}
                                            </Label>
                                        )
                                    })}
                                </div>
                                <div className="grid gap-3 sm:grid-cols-3">
                                    <div className="space-y-2">
                                        <Label htmlFor="default-period">
                                            {t("History.Default")}
                                        </Label>
                                        <Select
                                            value={history.default_period || "realtime"}
                                            onValueChange={(value) =>
                                                form.setValue(
                                                    "tsdb.default_period",
                                                    value === "realtime" ? "" : value,
                                                    { shouldDirty: true },
                                                )
                                            }
                                        >
                                            <SelectTrigger id="default-period">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="realtime">
                                                    {t("History.Realtime")}
                                                </SelectItem>
                                                {history.history_periods.map((period) => (
                                                    <SelectItem key={period} value={period}>
                                                        {period}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="dedup-interval">{t("History.Dedup")}</Label>
                                        <Select
                                            value={String(history.dedup_interval)}
                                            onValueChange={(value) =>
                                                form.setValue(
                                                    "tsdb.dedup_interval",
                                                    Number(value),
                                                    { shouldDirty: true },
                                                )
                                            }
                                        >
                                            <SelectTrigger id="dedup-interval">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {intervals.map((value) => (
                                                    <SelectItem key={value} value={String(value)}>
                                                        {value}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <FormField
                                        control={form.control}
                                        name="tsdb.retention_days"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>{t("History.Retention")}</FormLabel>
                                                <FormControl>
                                                    <Input
                                                        type="number"
                                                        min={1}
                                                        max={65535}
                                                        required
                                                        {...field}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </div>
                                <div className="text-sm text-muted-foreground" role="status">
                                    <p>{t("History.Saved", { ...saved })}</p>
                                    <p>
                                        {active
                                            ? t("History.Active", { ...active })
                                            : t("History.Disabled")}
                                    </p>
                                    {pending && (
                                        <p className="font-medium text-foreground">
                                            {t("History.Restart")}
                                        </p>
                                    )}
                                </div>
                            </fieldset>
                        )}
                        <Button type="submit">{t("Confirm")}</Button>
                    </form>
                </Form>
            </div>
        </div>
    )
}
