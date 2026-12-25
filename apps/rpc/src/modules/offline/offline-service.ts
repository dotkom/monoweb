import type { S3Client } from "@aws-sdk/client-s3"
import type { PresignedPost } from "@aws-sdk/s3-presigned-post"
import type { DBHandle } from "@dotkomonline/db"
import {
  OFFLINE_FILE_MAX_SIZE_KIB,
  OFFLINE_IMAGE_MAX_SIZE_KIB,
  type Offline,
  type OfflineId,
  type OfflineWrite,
} from "./offline"
import type { UserId } from "../user/user"
import { createS3PresignedPost, slugify } from "@dotkomonline/utils"
import { NotFoundError } from "../../error"
import type { Pageable } from "@dotkomonline/utils"
import { assertAllowedOfflineCoverUrl, readCoverAccentRgb } from "./offline-cover-accent"
import type { OfflineRepository } from "./offline-repository"

export interface OfflineService {
  create(handle: DBHandle, data: OfflineWrite): Promise<Offline>
  update(handle: DBHandle, offlineId: OfflineId, data: Partial<OfflineWrite>): Promise<Offline>
  findById(handle: DBHandle, offlineId: OfflineId): Promise<Offline | null>
  /**
   * Get an offline by its id
   *
   * @throws {NotFoundError} if the offline does not exist
   */
  getById(handle: DBHandle, offlineId: OfflineId): Promise<Offline>
  findMany(handle: DBHandle, page: Pageable): Promise<Offline[]>

  createFileUpload(
    handle: DBHandle,
    filename: string,
    contentType: string,
    createdByUserId: UserId
  ): Promise<PresignedPost>

  createImageUpload(
    handle: DBHandle,
    filename: string,
    contentType: string,
    createdByUserId: UserId
  ): Promise<PresignedPost>
}

export function getOfflineService(
  offlineRepository: OfflineRepository,
  s3Client: S3Client,
  s3BucketName: string
): OfflineService {
  return {
    async create(handle, data) {
      assertAllowedOfflineCoverUrl(data.imageUrl)
      const coverAccentRgb = await readCoverAccentRgb(data.imageUrl)

      return offlineRepository.create(handle, {
        ...data,
        coverAccentRgb,
      })
    },

    async update(handle, id, data) {
      const currentOffline = await offlineRepository.findById(handle, id)
      if (currentOffline === null) {
        throw new NotFoundError(`Offline(ID=${id}) not found`)
      }

      const nextImageUrl = data.imageUrl
      if (nextImageUrl === undefined || nextImageUrl === currentOffline.imageUrl) {
        return offlineRepository.update(handle, id, data)
      }

      assertAllowedOfflineCoverUrl(nextImageUrl)
      const coverAccentRgb = await readCoverAccentRgb(nextImageUrl)

      return offlineRepository.update(handle, id, {
        ...data,
        coverAccentRgb,
      })
    },

    async findById(handle, id) {
      return offlineRepository.findById(handle, id)
    },

    async getById(handle, id) {
      const offline = await this.findById(handle, id)
      if (offline === null) {
        throw new NotFoundError(`Offline(ID=${id}) not found`)
      }
      return offline
    },

    async findMany(handle, page) {
      return offlineRepository.findMany(handle, page)
    },

    async createFileUpload(_handle, filename, contentType, createdByUserId) {
      const uuid = crypto.randomUUID()
      const key = `offlines/${Date.now()}-${uuid}-${slugify(filename)}`

      return await createS3PresignedPost(s3Client, {
        bucket: s3BucketName,
        key,
        maxSizeKiB: OFFLINE_FILE_MAX_SIZE_KIB,
        contentType,
        createdByUserId,
      })
    },

    async createImageUpload(_handle, filename, contentType, createdByUserId) {
      const uuid = crypto.randomUUID()
      const key = `offlines/${Date.now()}-${uuid}-${slugify(filename)}`

      return await createS3PresignedPost(s3Client, {
        bucket: s3BucketName,
        key,
        maxSizeKiB: OFFLINE_IMAGE_MAX_SIZE_KIB,
        contentType,
        createdByUserId,
      })
    },
  }
}
