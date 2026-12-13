

export class TenantError extends Error {
    constructor(public readonly message : string , public readonly statusCode : number ){
        super(message);
        this.name = "Tenant Error"
    }
}

export const createTenant = async () => {
    
}