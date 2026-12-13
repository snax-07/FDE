"use client"

import {useState} from "react"
import {createTenant, TENANT_INDUSTRIES, type TenantIndustry} from "@/lib/services/tenant-service"

export function useTenantCreation(initialName = "") {
  const [tenantName, setTenantName] = useState(initialName)
  const [industry, setIndustry] = useState<TenantIndustry>("saas")
  const [isActive, setIsActive] = useState(true)

  const submitTenant = async () => {
    if (!tenantName.trim()) return null
    return createTenant({
      name: tenantName.trim(),
      industry,
      isActive,
    })
  }

  return {
    tenantName,
    industry,
    isActive,
    setTenantName,
    setIndustry,
    setIsActive,
    submitTenant,
    industries: TENANT_INDUSTRIES,
  }
}
