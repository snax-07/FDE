"use client"

import {useParams} from "next/navigation"
import TenantWorkspace from "@/app/v1/a/dashboard/tenant/TenantWorkspace"

export default function TenantWorkspacePage() {
  const params = useParams<{id: string}>()
  return <TenantWorkspace tenantId={params?.id} />
}
