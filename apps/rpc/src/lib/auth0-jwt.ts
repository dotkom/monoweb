import { TRPCError } from "@trpc/server"
import {
  type FlattenedJWSInput,
  type GetKeyFunction,
  type JWTHeaderParameters,
  createRemoteJWKSet,
  errors,
  jwtVerify,
} from "jose"

/**
 * JWT verification for Auth0 access tokens and ID tokens.
 */
export class Auth0JwtService {
  private jwks: GetKeyFunction<JWTHeaderParameters, FlattenedJWSInput> | null = null
  private readonly jwksUrl: URL
  private readonly issuer: string
  private readonly audiences: string[]

  public constructor(issuer: string, audiences: string[]) {
    const issuerWithoutTrailingSlash = issuer.replace(/\/$/, "")

    this.issuer = issuer
    this.audiences = audiences
    this.jwksUrl = new URL(`${issuerWithoutTrailingSlash}/.well-known/jwks.json`)
  }

  public async verify(accessToken: string) {
    this.jwks ??= createRemoteJWKSet(this.jwksUrl, {})

    try {
      return await jwtVerify(accessToken, this.jwks, {
        clockTolerance: "5s",
        algorithms: ["RS256"],
        issuer: `${this.issuer}/`,
        audience: this.audiences,
        typ: "JWT",
      })
    } catch (cause) {
      // tRPC retries the requests on errors. We throw an unauthenticated error on an invalid access token so tRPC won't
      // retry the request with the same old token
      if (
        cause instanceof errors.JWTExpired ||
        cause instanceof errors.JWTClaimValidationFailed ||
        cause instanceof errors.JWSInvalid ||
        cause instanceof errors.JWTInvalid ||
        cause instanceof errors.JWSSignatureVerificationFailed ||
        cause instanceof errors.JOSEAlgNotAllowed ||
        cause instanceof errors.JWKSNoMatchingKey
      ) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid or expired token",
          cause,
        })
      }

      throw cause
    }
  }
}
