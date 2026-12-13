import { createAgentDTO } from "../../application/dto/agents.dto"
import { createAgentSchema } from "../../http/schemas/v1/agent.schema"
import { prisma } from "../../infrastructure/database/client"



export class _AGENTS_ERROR_  extends Error {
    constructor(message : string){
        super(message)
        this.name = "Agent Error"
    }
}


export async function getAgents(
    userId : string,
    tenantId : string
){
    try {
        if(!userId || !tenantId) throw new _AGENTS_ERROR_("Cred is not available")
        
        const agents = await prisma.tenantMembership.findMany({
            where : {
                userId,
                tenantId
            },
            select : {
                tenant : {
                    select : {
                        agents : true
                    }
                }
            }
        })

        return agents;
    } catch (error : any) {
        throw new _AGENTS_ERROR_(error.message || "Error while fetching agents")
    }
}


export async function createAgents(
    payload : createAgentDTO,
    tenantId : string
){
    try {
        const slug = createSlug(payload.name)

        const createdAgent = await prisma.agent.create({
            data : {
                name : payload.name as string,
                slug,
                description : payload.description as string,
                status : "DRAFT",
                tenant : {
                    connect : {
                        id : tenantId as string
                    }
                }
            }
        })

        return createdAgent;
    } catch (error : any) {
        throw new _AGENTS_ERROR_(error.message || "Error while creating the agent !")
    }
}



//HELPER




export function createSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove accents
    .replace(/[^a-z0-9\s-]/g, "")   // Remove special characters
    .replace(/\s+/g, "-")           // Replace spaces with hyphens
    .replace(/-+/g, "-")             // Remove duplicate hyphens
    .replace(/^-|-$/g, "");          // Trim hyphens
}