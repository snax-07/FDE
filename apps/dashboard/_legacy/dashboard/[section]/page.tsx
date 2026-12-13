"use client"

import {useParams} from "next/navigation"
import TenantWorkspace from "@/app/v1/a/dashboard/tenant/TenantWorkspace"

export default function DashboardSectionPage() {
  const params = useParams<{section: string}>()
  return <TenantWorkspace section={params?.section} />
}
