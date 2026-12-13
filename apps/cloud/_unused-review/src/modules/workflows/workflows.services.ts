import { Prisma } from "@prisma/client"
import { prisma } from "../../infrastructure/database/client";
import { createTenant } from "../../http/schemas/v1/tenant.schema";


export class TenantError extends Error{
    constructor(message : string , public readonly statusCode : number){
        super(message);
        this.name = 'TenantError'
    }
}

function _global_tenant_error_handler_ (err : Error | Prisma.PrismaClientKnownRequestError | any , message : string){
     if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
              throw new TenantError(message, 409)
            }
            throw err;
}

export async function getTenantForUserId(
    userId : string,
    tenantId : string
){
    try {
        if(!userId || !tenantId) throw new Error("Cred are not available !");

        const tenantOverview = await prisma.tenantMembership.findFirstOrThrow({
            where : {
                userId,
                tenantId
            },
            select : {
                tenant : true
            }
        })


        console.log("Tenant overview \n\n\n\n" , tenantOverview)
        return tenantOverview
    } catch (error) {
       _global_tenant_error_handler_(error , "Tenant are not available for this user.");
    }
}


export async function createTenant(
    metadata : createTenant
) {
    try {
        const createdTenant = await prisma.tenant.create({
            data : metadata as any
        });
         
        return {
            ...metadata, 
             id : createdTenant.id as string
        }
    } catch (error) {
        _global_tenant_error_handler_(error , "Error while creating the tenant.");
    }
}



export async function tenantOverview(
    userId : string
) {
    try {
        const userCreateedTenantIdS = await prisma.user.findUnique({
            where : {
                id : userId as string
            },
            select : {
                createdTenants : {
                    select : {
                        id : true,
                        _count : {
                            select : {
                                memberships : true,
                                agentRuns : true,
                                approvals : {
                                    where : {
                                        status : "PENDING"
                                    }
                                }
                            }
                        }
                    }
                }
            }
        });

        console.dir(userCreateedTenantIdS, { depth: null, colors: true });
    } catch (error) {
        throw  _global_tenant_error_handler_(error , "Error while fetching the tenant details ! ");
    }
}


//

export async function allTenantsForUserIdOverView(userId: string) {
    try {
        if (!userId) {
            throw new Error("User is empty!");
        }

        const overview = await prisma.$transaction(async (tx) => {

            // 1. Get user and all tenants created by this user
            const user = await tx.user.findUnique({
                where: {
                    id: userId
                },
                select: {
                    _count: {
                        select: {
                            createdTenants: true
                        }
                    },
                    createdTenants: {
                        select: {
                            id: true,
                            status: true
                        }
                    }
                }
            });

            if (!user) {
                throw new Error("User not found!");
            }

            // 2. Total tenants created by user
            const tenantCount = user._count.createdTenants;

            // 3. Filter active tenants
            const activeTenantIds = user.createdTenants
                .filter(tenant => tenant.status === "ACTIVE")
                .map(tenant => tenant.id);

            const activeTenants = activeTenantIds.length;

            // 4. Count pending approvals for active tenants
            const pendingApprovals = await tx.approvalRequest.count({
                where: {
                    tenantId: {
                        in: activeTenantIds
                    },
                    status: "PENDING"
                }
            });

            // 5. Count invitations
            // Assumption: invitations received by this user
            const invitations = await tx.tenantInvitation.count({
                where: {
                    email: {
                        equals: undefined
                    }
                }
            });

            return {
                tenantCount,
                activeTenants,
                pendingApprovals,
                invitations
            };
        });

        return overview;

    } catch (error) {
        throw _global_tenant_error_handler_(error , "Error while getting the overview");
    }
}


export async function allTenantsForUserId(id : string) {
    try {
        return await prisma.tenantMembership.findMany({
            where : {
                userId : id as string
            },
            select : {
                tenant : true
            }
        })
    } catch (error) {
        throw _global_tenant_error_handler_(error , "Error while fetching all tenants !")
    }
}
